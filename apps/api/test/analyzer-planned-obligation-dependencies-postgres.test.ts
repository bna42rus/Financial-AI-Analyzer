import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { after,before,test } from 'node:test';
import type { PoolClient } from 'pg';
import { prepareFinance } from '../src/finance.ts';
import { obligationChange } from '../src/obligations.ts';
import { readRecognitionPlannedObligationEdgesLocked } from '../src/analyzer-recognition-obligation-list-edges.ts';
import { cancelInactiveRecognitionPlannedObligationLocked } from '../src/analyzer-recognition-obligation-list-pending.ts';
import { recognitionContract } from '../src/analyzer-recognition-dispatch.ts';
import { prepareRecognitionPublication } from '../src/analyzer-recognition-publication.ts';
import { plannedRecognitionObligationDependencyEvidence,recognitionPlannedObligationIntent,recognitionPlannedObligationPlaceholder,
  recognitionPlannedObligationReady,recognitionPlannedObligationReceiptVersion } from '../src/analyzer-recognition-obligation-list-receipt.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
import { postgresFixture } from './postgres.ts';

let pg:Awaited<ReturnType<typeof postgresFixture>>;
const id=(n:number)=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const owner='obligation-0073-owner',foreign='obligation-0073-foreign',overflow='obligation-0073-overflow';
const generation=(user:string)=>id(user===owner?1:user===foreign?2:3), when='2026-12-19T13:00:00.000Z';
const sourceOne=id(30),sourceTwo=id(31),otherSource=id(32);
const global={revision:0,filter:{},touched:{}},quota={available:false,limit:null,used:0,remaining:null,periodStart:null,resetAt:null,warning:null};
const requestVersion='cashneuro-next-store/1',checkpointVersion='cashneuro-recognition-checkpoint/1',key=Buffer.alloc(32,117);
const rent={label:'Аренда',kind:'mandatory',certainty:'confirmed',amountRubles:'120.25',firstDate:'2026-12-01',repeat:'once'};
const excluded={...rent,label:'Связь',amountRubles:'13.11'}, another={...rent,label:'Страховка'};
function scope(user:string,chat:number){return {ownerId:user,generation:generation(user),chatId:id(chat),chatEpoch:id(chat+1000)};}
type Scope=ReturnType<typeof scope>;
const edge=(obligationId:string,r='0',role='display')=>({id:obligationId,revision:r,role});
type Edge=ReturnType<typeof edge>;
async function within<T>(user:string,fn:(db:PoolClient)=>Promise<T>){
  const db=await pg.finance.connect();try{
    await db.query('BEGIN');await prepareFinance(db,user);const v=await fn(db);await db.query('COMMIT');return v;
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
async function seed(user:string,chatNumbers:number[]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic dependency fixture',$2,true,now(),now())",[user,user+'@example.test']);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[user]);
  await pg.owner.query('INSERT INTO finance.workspace(user_id,generation,marketplace_catalog_initialized,bank_events_repaired,classifier_dictionary_initialized) VALUES($1,$2,true,true,true)',[user,generation(user)]);
  await pg.owner.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')",[user]);
  await pg.owner.query('INSERT INTO finance.analyzer_globals(user_id,generation,revision,snapshot) VALUES($1,$2,0,$3)',[user,generation(user),global]);
  for(const n of chatNumbers)await pg.owner.query('INSERT INTO finance.analyzer_chat(user_id,id,epoch) VALUES($1,$2,$3)',[user,id(n),id(n+1000)]);
}
before(async()=>{
  pg=await postgresFixture();
  if(!(await pg.owner.query("SELECT to_regclass('finance.analyzer_obligation_dependency') AS table_name")).rows[0]?.table_name){
    await pg.owner.query(await readFile(new URL('../../../packages/database/migrations/0073_analyzer_planned_obligation_dependencies.sql',import.meta.url),'utf8'));
  }
  for(const [u,chats] of [[owner,[10,11,12,13,14,15,16,17,18,19]],[foreign,[20]],[overflow,[25]]] as const)await seed(u,[...chats]);
  const source=(user:string,oid:string,entry:typeof rent)=>pg.owner.query(
    'INSERT INTO finance.obligation(user_id,id,label_key,entry) VALUES($1,$2,lower($3),$4)',[user,oid,entry.label,entry]);
  await source(owner,sourceOne,rent);await source(owner,sourceTwo,excluded);await source(owner,otherSource,another);
  await source(foreign,sourceTwo,{...excluded,amountRubles:'987654'});
});
after(async()=>{await pg?.close();});
async function stage(db:PoolClient,sc:Scope,n:number,isPlanned=true){
  const requestId=id(n),text=isPlanned?'Покажи сохранённые обязательства кроме «Связь»':'Независимый ответ без использования обязательств';
  const st=(await db.query(`SELECT w.revision::text,c.erasure_revision::text AS erasure FROM finance.workspace w
    JOIN finance.analyzer_chat c ON c.user_id=w.user_id WHERE w.user_id=$1 AND c.id=$2`,[sc.ownerId,sc.chatId])).rows[0]!;
  const body={id:requestId,text,chatId:sc.chatId,chatEpoch:sc.chatEpoch,generation:sc.generation};
  const request={version:requestVersion,body,recognition:{publication:checkpointVersion}};
  const expected={recognitionScopeVersion:1,...(isPlanned?{plannedObligationView:recognitionPlannedObligationIntent}:{}),
    dataRevision:String(st.revision),accessRevision:'0',erasureRevision:String(st.erasure),globalRevision:0,timezone:'Europe/Moscow'};
  const answer={registryVersion:'analyzer/5',mode:'deterministic',text:isPlanned?recognitionPlannedObligationPlaceholder:'Независимый защищённый ответ.',
    generation:sc.generation,revision:expected.dataRevision,computedAt:when};
  await db.query(`INSERT INTO finance.analyzer_task_request(user_id,id,chat_id,chat_epoch,generation,request,input,expected,anchor_at,period_start,execution_token,execution_until)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,clock_timestamp()+interval '60 seconds')`,
    [sc.ownerId,requestId,sc.chatId,sc.chatEpoch,sc.generation,request,{now:when,global},expected,when,id(n+5000)]);
  await db.query('INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,context,request) VALUES($1,$2,$3,$4,$5,NULL,$6)',
    [sc.ownerId,requestId,sc.chatId,text,answer,body]);
  return {sc,requestId,answer,request,expected,isPlanned,text};
}
async function attach(db:PoolClient,row:Awaited<ReturnType<typeof stage>>,e:Edge,alter:{user?:string;generation?:string}={}){
  return db.query(`INSERT INTO finance.analyzer_obligation_dependency(user_id,message_id,generation,obligation_id,obligation_revision,role)
    VALUES($1,$2,$3,$4,$5,$6)`,[alter.user??row.sc.ownerId,row.requestId,alter.generation??row.sc.generation,e.id,e.revision,e.role]);
}
async function publish(db:PoolClient,row:Awaited<ReturnType<typeof stage>>,edges:Edge[],active:boolean,damage?:'extra_value'|'wrong_status'){
  const {requestId,answer,sc,request,expected,isPlanned,text}=row;
  const frame={requestId,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(expected)};
  const descriptor={version:recognitionPlannedObligationReceiptVersion,frame,recipeDigest:'7'.repeat(64),
    ...(damage==='extra_value'?{amountMinor:'13371337'}:{})};
  const staged={outcomes:isPlanned?[{id:'request',status:damage==='wrong_status'?'view_ready':recognitionPlannedObligationReady,output:descriptor}]:[{id:'request',status:'unavailable'}],execution:null,planDigest:null};
  const reply={id:requestId,answer,quota,result:{version:checkpointVersion,status:'planless',planDigest:null,
    asOfRevision:expected.dataRevision,historical:false,replayed:false,understandingCalls:0}};
  const result={reply,staged};
  const dependencies=isPlanned?plannedRecognitionObligationDependencyEvidence(edges):{transactions:[],statementFiles:[]};assert.ok(dependencies);
  const publication=prepareRecognitionPublication({...frame,requestFingerprint:recognitionDigest(request),scope:sc,
    planDigest:null,resultDigest:recognitionDigest(result),dependencyDigest:recognitionDigest(dependencies)},key);
  const checkpoint={version:checkpointVersion,head:requestId,mac:publication.mac};
  const receipt={fingerprint:publication.requestFingerprint,calls:[],conversation:{publication,checkpoint},result};
  await db.query('INSERT INTO finance.assistant_run(user_id,request_id,workflow,receipt) VALUES($1,$2,$3,$4)',[sc.ownerId,requestId,requestVersion,receipt]);
  await db.query("UPDATE finance.analyzer_task_request SET state='completed',reply=$3,execution_token=NULL,execution_until=NULL WHERE (user_id,id)=($1,$2)",[sc.ownerId,requestId,reply]);
  if(active)await db.query('INSERT INTO finance.assistant_conversation(user_id,chat_id,chat_epoch,generation,conversation) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id,chat_id) DO UPDATE SET conversation=EXCLUDED.conversation',
    [sc.ownerId,sc.chatId,sc.chatEpoch,sc.generation,checkpoint]);
}
const saveView=(s:Scope,n:number,edges:Edge[],active=true,isPlanned=true)=>within(s.ownerId,async db=>{
  const row=await stage(db,s,n,isPlanned);for(const e of edges)await attach(db,row,e);await publish(db,row,edges,active);
});
const change=(user:string,oid:string,payload:JsonObject)=>within(user,db=>obligationChange(db,user,{generation:generation(user),id:oid,...payload}));
function evidence(user:string,n:number){return pg.owner.query(`SELECT
  (SELECT to_jsonb(m) FROM finance.analyzer_message m WHERE (m.user_id,m.id)=($1,$2)) AS message,
  (SELECT to_jsonb(t) FROM finance.analyzer_task_request t WHERE (t.user_id,t.id)=($1,$2)) AS task,
  (SELECT to_jsonb(a) FROM finance.assistant_run a WHERE (a.user_id,a.request_id)=($1,$2)) AS run,
  (SELECT count(*)::int FROM finance.analyzer_task_cancel t WHERE (t.user_id,t.request_id)=($1,$2)) AS tombstone,
  (SELECT count(*)::int FROM finance.analyzer_obligation_dependency d WHERE (d.user_id,d.message_id)=($1,$2)) AS edges`,[user,id(n)]).then(q=>q.rows[0]!);}
const focus=(sc:Scope)=>pg.owner.query(`SELECT c.erasure_revision::text AS erasure,a.conversation FROM finance.analyzer_chat c
 LEFT JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id)=(c.user_id,c.id) WHERE (c.user_id,c.id)=($1,$2)`,[sc.ownerId,sc.chatId]).then(q=>q.rows[0]!);

test('empty protected lineage permits trusted cascade cleanup but not app-role truncate',async()=>{
  const before=await pg.owner.query('SELECT count(*)::int AS n FROM finance.analyzer_obligation_dependency');
  assert.equal(before.rows[0]?.n,0);
  const admin=await pg.owner.connect();
  try{
    await admin.query('BEGIN');await admin.query('TRUNCATE identity.auth_user CASCADE');
    const empty=await admin.query('SELECT count(*)::int AS n FROM finance.obligation');assert.equal(empty.rows[0]?.n,0);
  }finally{try{await admin.query('ROLLBACK');}finally{admin.release();}}
  assert.ok((await pg.owner.query('SELECT 1 FROM finance.obligation WHERE user_id=$1',[owner])).rowCount);
  await assert.rejects(within(owner,db=>db.query('TRUNCATE finance.obligation CASCADE')),{code:'42501'});
});

test('locked planned edges distinguish an exact empty owned message from absent, unmarked or foreign scope',async()=>{
  const own=scope(owner,12),generationId=own.generation;
  assert.equal(await within(owner,db=>readRecognitionPlannedObligationEdgesLocked(db,owner,id(77),generationId)),null);
  const rollback=new Error('abort synthetic planned dependency witness only');
  await assert.rejects(within(owner,async db=>{
    const row=await stage(db,own,77);
    assert.deepEqual(await readRecognitionPlannedObligationEdgesLocked(db,owner,row.requestId,generationId),[]);
    assert.equal(await readRecognitionPlannedObligationEdgesLocked(db,owner,row.requestId,generation(foreign)),null);
    assert.equal(await readRecognitionPlannedObligationEdgesLocked(db,foreign,row.requestId,generation(foreign)),null);
    const selected=[edge(sourceOne),edge(sourceTwo,'0','selector_witness')];
    for(const e of selected)await attach(db,row,e);
    assert.deepEqual(await readRecognitionPlannedObligationEdgesLocked(db,owner,row.requestId,generationId),selected);
    const ordinary=await stage(db,own,78,false);
    assert.equal(await readRecognitionPlannedObligationEdgesLocked(db,owner,ordinary.requestId,generationId),null);
    throw rollback;
  }), error=>error===rollback);
  assert.equal(await within(owner,db=>readRecognitionPlannedObligationEdgesLocked(db,owner,id(77),generationId)),null);
});

test('closed provenance: refuses unmarked/wrong revision/generation/owner/role and prevents draft or fake descriptor commits',async()=>{
  const opts:Array<{planned?:boolean;e:Edge;generation?:string;user?:string}>=[{planned:false,e:edge(sourceOne)},{e:edge(sourceOne,'1')},{e:edge(sourceOne,'0','actual_settlement')},
    {e:edge(sourceOne),generation:generation(foreign)},{e:edge(sourceOne),user:foreign},{e:edge(id(400))}];
  for(const [i,opt] of opts.entries())await assert.rejects(within(owner,async db=>{
    const row=await stage(db,scope(owner,12),90+i,opt.planned??true);await attach(db,row,opt.e,opt);
  }),(error:unknown)=>error instanceof Error&&'code' in error&&
    (error.code==='23514'||!!opt.user&&error.code==='42501'));
  await assert.rejects(within(owner,async db=>{const row=await stage(db,scope(owner,13),110);await attach(db,row,edge(sourceOne));}),/INVALID_PLANNED_OBLIGATION_PUBLICATION/u);
  for(const [i,damage] of (['extra_value','wrong_status'] as const).entries())await assert.rejects(within(owner,async db=>{
    const row=await stage(db,scope(owner,14),120+i);const edges=[edge(sourceOne)];await attach(db,row,edges[0]!);await publish(db,row,edges,true,damage);
  }),/INVALID_PLANNED_OBLIGATION_PUBLICATION/u);
  for(const n of [90,110,120,121])assert.deepEqual(await evidence(owner,n),{message:null,task:null,run:null,tombstone:0,edges:0});
});

test('retire only the affected view and copied state; exclude witnesses, independent same-chat history, foreign and paid accounting',async()=>{
  const chat=scope(owner,10),anotherChat=scope(owner,11),foreignChat=scope(foreign,20);
  await saveView(chat,150,[edge(sourceOne),edge(sourceTwo,'0','selector_witness')]);
  await saveView(chat,151,[],true,false); // independent signed same-chat head
  await saveView(anotherChat,153,[edge(otherSource)]);
  await saveView(foreignChat,154,[edge(sourceTwo)]); // same source UUID, different owner
  await pg.owner.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,model,input_tokens,output_tokens,usage_state)
    VALUES($1,$2,'plan',$3,'completed','synthetic-unrelated-audit',12,4,'reported')`,[owner,id(151),'e'.repeat(64)]);
  const audit=(await pg.owner.query('SELECT to_jsonb(r) AS v FROM commerce.analyzer_request r WHERE (r.user_id,r.request_id)=($1,$2)',[owner,id(151)])).rows[0]!.v;
  const before=await evidence(owner,150),independent=await evidence(owner,151),otherChat=await evidence(owner,153),otherOwner=await evidence(foreign,154),head=await focus(chat);
  assert.equal(before.edges,2);assert.equal(head.erasure,'0');
  await change(owner,sourceTwo,{kind:'save',revision:'0',entry:excluded,enabled:true});assert.deepEqual(await evidence(owner,150),before);
  await change(owner,sourceTwo,{kind:'save',revision:'0',entry:{...excluded,amountRubles:'50'},enabled:false});
  assert.deepEqual(await evidence(owner,150),{message:null,task:null,run:null,tombstone:1,edges:0});
  assert.deepEqual(await evidence(owner,151),independent);
  assert.deepEqual(await focus(chat),{...head,erasure:'1'});
  assert.deepEqual(await evidence(owner,153),otherChat);assert.deepEqual(await evidence(foreign,154),otherOwner);
  assert.deepEqual((await pg.owner.query('SELECT to_jsonb(r) AS v FROM commerce.analyzer_request r WHERE (r.user_id,r.request_id)=($1,$2)',[owner,id(151)])).rows[0]!.v,audit);
  const active=scope(owner,15);await saveView(active,155,[edge(sourceOne)]);
  await change(owner,sourceOne,{kind:'delete',revision:'0'});
  assert.deepEqual(await evidence(owner,155),{message:null,task:null,run:null,tombstone:1,edges:0});
  assert.deepEqual(await focus(active),{conversation:{version:'cashneuro-recognition-head-retired/1'},erasure:'1'}); // only the exact retired pointer
  await change(owner,sourceOne,{kind:'save',revision:null,entry:rent,enabled:true});
  assert.deepEqual(await evidence(owner,155),{message:null,task:null,run:null,tombstone:1,edges:0});
  assert.equal((await pg.owner.query('SELECT revision FROM finance.obligation WHERE (user_id,id)=($1,$2)',[owner,sourceOne])).rows[0]?.revision,'0');
  const ri=await within(foreign,db=>db.query('SELECT user_id FROM finance.analyzer_obligation_dependency WHERE user_id=$1',[owner]));assert.deepEqual(ri.rows,[]);
  await assert.rejects(pg.control.query('SELECT * FROM finance.analyzer_obligation_dependency'),{code:'42501'});
  await assert.rejects(within(owner,db=>db.query('UPDATE finance.analyzer_obligation_dependency SET role=$1 WHERE user_id=$2',['selector_witness',owner])),{code:'42501'});
  await assert.rejects(within(owner,db=>db.query('DELETE FROM finance.analyzer_obligation_dependency WHERE user_id=$1',[owner])),{code:'42501'});
  await assert.rejects(pg.owner.query('TRUNCATE finance.obligation CASCADE'),/OBLIGATION_TRUNCATE_REQUIRES_SOURCE_ERASURE/u);
  await assert.rejects(pg.owner.query('TRUNCATE identity.auth_user CASCADE'),/OBLIGATION_TRUNCATE_REQUIRES_SOURCE_ERASURE/u);
  assert.deepEqual(await evidence(foreign,154),otherOwner); // protected bulk cleanup rolled back
});

test('refuses more than 120 private edges and rolls back an interrupted selective erasure',async()=>{
  await pg.owner.query(`INSERT INTO finance.obligation(user_id,id,label_key,entry)
    SELECT $1,gen_random_uuid(),'fixture '||n,jsonb_set($2::jsonb,'{label}',to_jsonb('Fixture '||n)) FROM generate_series(1,121) AS n`,[overflow,JSON.stringify(rent)]);
  await assert.rejects(within(overflow,async db=>{
    const row=await stage(db,scope(overflow,25),170);
    await db.query(`INSERT INTO finance.analyzer_obligation_dependency(user_id,message_id,generation,obligation_id,obligation_revision,role)
      SELECT user_id,$2,$3,id,revision,'display' FROM finance.obligation WHERE user_id=$1 ORDER BY id`,[overflow,row.requestId,generation(overflow)]);
  }),/INVALID_PLANNED_OBLIGATION_DEPENDENCY/u);
  assert.equal((await evidence(overflow,170)).edges,0);
  const active=scope(owner,16);await saveView(active,171,[edge(otherSource)]);const before=await evidence(owner,171),head=await focus(active);
  await assert.rejects(within(owner,async db=>{
    await db.query('DELETE FROM finance.obligation WHERE (user_id,id)=($1,$2)',[owner,otherSource]);
    throw Error('SYNTHETIC_ROLLBACK');
  }),/SYNTHETIC_ROLLBACK/u);
  assert.deepEqual(await evidence(owner,171),before);assert.deepEqual(await focus(active),head);
});

// Genuine finance_api write transactions in this disposable database. On
// purpose the mutator takes only its source row lock: normal application
// mutations also serialize on the workspace lock. These cases prove the
// independent C10 SELECT FOR SHARE / exact-revision database boundary.
async function startRaceSide(user:string){
  const db=await pg.finance.connect();
  try{
    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const {rows:[row]}=await db.query<{pid:number}>(`SELECT pg_backend_pid() AS pid,
      set_config('app.user_id',$1,true),set_config('lock_timeout','10s',true),set_config('statement_timeout','12s',true)`,[user]);
    assert.ok(row);return {db,pid:row.pid,open:true};
  }catch(error){try{await db.query('ROLLBACK');}finally{db.release();}throw error;}
}
type RaceSide=Awaited<ReturnType<typeof startRaceSide>>;
async function finishRaceSide(side:RaceSide,op:'COMMIT'|'ROLLBACK'){
  if(side.open){await side.db.query(op);side.open=false;}
}
async function closeRaceSide(side:RaceSide|undefined){
  if(!side)return;
  try{await finishRaceSide(side,'ROLLBACK');}finally{side.db.release();}
}
function watchStatement<T>(promise:Promise<T>){
  let settled=false;
  const result=promise.then(value=>{settled=true;return {ok:true as const,value};},
    (error:unknown)=>{settled=true;return {ok:false as const,error};});
  return {result,settled:()=>settled};
}
async function seeRealBlock(waiter:RaceSide,holder:RaceSide,settled:()=>boolean){
  const limit=performance.now()+5000;
  while(performance.now()<limit){
    const {rows:[r]}=await pg.owner.query<{blocked:boolean}>(
      'SELECT $2::integer=ANY(pg_blocking_pids($1::integer)) AS blocked',[waiter.pid,holder.pid]);
    if(r?.blocked)return;
    if(settled())assert.fail('expected a real PostgreSQL wait on the observed competing transaction');
  }
  assert.fail('did not observe the expected PostgreSQL blocking PID before the diagnostic deadline');
}
async function seedRace(user:string,chat:number,independentId:number){
  const sc=scope(user,chat);await seed(user,[chat]);
  await pg.owner.query(`INSERT INTO finance.obligation(user_id,id,label_key,entry)
    VALUES($1,$2,'аренда',$3),($1,$4,'связь',$5)`,[user,sourceOne,rent,sourceTwo,excluded]);
  await saveView(sc,independentId,[],true,false);
  await pg.owner.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,model,input_tokens,output_tokens,usage_state)
    VALUES($1,$2,'plan',$3,'completed','synthetic-unrelated-audit',12,4,'reported')`,[user,id(independentId),'a'.repeat(64)]);
  return sc;
}
async function paidCopies(user:string,n:number){
  return (await pg.owner.query(`SELECT
    ARRAY(SELECT to_jsonb(q) FROM commerce.analyzer_request q WHERE (q.user_id,q.request_id)=($1,$2) ORDER BY q.step) AS requests,
    ARRAY(SELECT to_jsonb(q) FROM commerce.ai_cost_reservation q WHERE (q.user_id,q.request_id)=($1,$2) ORDER BY q.step) AS reservations,
    ARRAY(SELECT to_jsonb(q) FROM commerce.analyzer_usage q WHERE (q.user_id,q.request_id)=($1,$2)) AS usage`,[user,id(n)])).rows[0];
}
const noPaidCopies={requests:[],reservations:[],usage:[]};

test('C10 shares the exact excluded source first; a waiting real finance_api delete retires after commit', {timeout:30000}, async()=>{
  const user='obligation-0073-race-c10-first',sc=await seedRace(user,37,220);
  const independent=await evidence(user,220),head=await focus(sc),paid=await paidCopies(user,220);
  const publisher=await startRaceSide(user);let eraser:RaceSide|undefined;
  try{
    await prepareFinance(publisher.db,user);
    const row=await stage(publisher.db,sc,221),edges=[edge(sourceOne),edge(sourceTwo,'0','selector_witness')];
    for(const e of edges)await attach(publisher.db,row,e);
    // Keep the independent head in focus even after the planned result commits.
    await publish(publisher.db,row,edges,false);
    eraser=await startRaceSide(user);
    const blocked=watchStatement(eraser.db.query('DELETE FROM finance.obligation WHERE (user_id,id)=($1,$2)',[user,sourceTwo]));
    await seeRealBlock(eraser,publisher,blocked.settled);
    await finishRaceSide(publisher,'COMMIT');
    const erased=await blocked.result;assert.ok(erased.ok,erased.ok?undefined:String(erased.error));assert.equal(erased.value.rowCount,1);
    // Deletion has executed on its own backend but is not yet committed. A
    // third connection can observe that the first transaction really did
    // publish the full edge set (this is not simply a rejected writer test).
    assert.equal((await evidence(user,221)).edges,2);
    await finishRaceSide(eraser,'COMMIT');
    assert.deepEqual(await evidence(user,221),{message:null,task:null,run:null,tombstone:1,edges:0});
    assert.deepEqual(await evidence(user,220),independent);
    assert.deepEqual(await focus(sc),{...head,erasure:'1'});
    assert.deepEqual(await paidCopies(user,221),noPaidCopies);assert.deepEqual(await paidCopies(user,220),paid);
  }finally{try{await closeRaceSide(publisher);}finally{await closeRaceSide(eraser);}}
});

test('source edit locks first; waiting real C10 attach refuses stale excluded witness and rolls back earlier staged rows', {timeout:30000}, async()=>{
  const user='obligation-0073-race-source-first',sc=await seedRace(user,38,230);
  const independent=await evidence(user,230),head=await focus(sc),paid=await paidCopies(user,230);
  const writer=await startRaceSide(user);let publisher:RaceSide|undefined;
  try{
    const changed=await writer.db.query('UPDATE finance.obligation SET enabled=false WHERE (user_id,id)=($1,$2) RETURNING revision::text',[user,sourceTwo]);
    assert.equal(changed.rows[0]?.revision,'1');
    publisher=await startRaceSide(user);await prepareFinance(publisher.db,user);
    const row=await stage(publisher.db,sc,231);
    await attach(publisher.db,row,edge(sourceOne)); // staged, never committed
    const blocked=watchStatement(attach(publisher.db,row,edge(sourceTwo,'0','selector_witness')));
    await seeRealBlock(publisher,writer,blocked.settled);
    await finishRaceSide(writer,'COMMIT');
    const refused=await blocked.result;assert.equal(refused.ok,false);
    if(refused.ok)assert.fail('stale excluded source unexpectedly attached');
    assert.ok(refused.error instanceof Error);assert.match(refused.error.message,/INVALID_PLANNED_OBLIGATION_DEPENDENCY/u);
    await finishRaceSide(publisher,'ROLLBACK');
    assert.deepEqual(await evidence(user,231),{message:null,task:null,run:null,tombstone:0,edges:0});
    assert.deepEqual(await evidence(user,230),independent);assert.deepEqual(await focus(sc),head);
    assert.deepEqual(await paidCopies(user,231),noPaidCopies);assert.deepEqual(await paidCopies(user,230),paid);
  }finally{try{await closeRaceSide(writer);}finally{await closeRaceSide(publisher);}}
});

test('actual planned expiry SQL retires only an owned, clean inactive claim and never settles a cost row',async()=>{
  const own=scope(owner,19), clean=id(201), live=id(202), withUsage=id(203), separate=scope(owner,18);
  const oldOther=id(204), f='2'.repeat(64), anchor='2026-12-19 13:00:00+00';
  const base={checkpointMac:null,checkpointHead:null,erasureRevision:'0',globalRevision:0,dataRevision:'0',accessRevision:'0',timezone:'Europe/Moscow'};
  const ctx={expected:base,global,anchor,start:anchor};
  const insert=async(db:PoolClient,sc:Scope,requestId:string,expired:boolean)=>{
    const body={id:requestId,text:'Покажи сохранённые обязательства',chatId:sc.chatId,chatEpoch:sc.chatEpoch,generation:sc.generation};
    const request={version:requestVersion,body,recognition:{publication:checkpointVersion,protocol:recognitionContract.transportVersion}};
    await db.query(`INSERT INTO finance.analyzer_task_request(user_id,id,chat_id,chat_epoch,generation,request,input,expected,
      anchor_at,period_start,execution_token,execution_until) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$2,
      clock_timestamp()+CASE WHEN $10 THEN interval '-1 minute' ELSE interval '1 minute' END)`,
      [sc.ownerId,requestId,sc.chatId,sc.chatEpoch,sc.generation,request,{now:when,global},
      {...base,recognitionScopeVersion:1,plannedObligationView:recognitionPlannedObligationIntent},anchor,expired]);
    await db.query('INSERT INTO finance.assistant_run(user_id,request_id,workflow,receipt) VALUES($1,$2,$3,$4)',
      [sc.ownerId,requestId,requestVersion,{fingerprint:f,calls:[]}]);
  };
  await within(owner,async db=>{
    await insert(db,own,clean,true);await insert(db,own,live,false);await insert(db,own,withUsage,true);await insert(db,separate,oldOther,true);
  });
  await pg.owner.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,model,input_tokens,output_tokens,usage_state)
    VALUES($1,$2,'plan',$3,'received','synthetic-expiry-must-not-touch',12,4,'reported')`,[owner,withUsage,f]);
  const usage=()=>pg.owner.query('SELECT to_jsonb(r) AS v FROM commerce.analyzer_request r WHERE (r.user_id,r.request_id)=($1,$2)',[owner,withUsage]).then(q=>q.rows[0]!.v);
  const before=await usage();
  assert.deepEqual(await within(owner,db=>cancelInactiveRecognitionPlannedObligationLocked(db,own,{id:clean,fingerprint:'3'.repeat(64)})),[]);
  assert.deepEqual(await within(owner,db=>cancelInactiveRecognitionPlannedObligationLocked(db,own,{retain:clean,current:ctx})),[]);
  assert.deepEqual(await within(owner,db=>cancelInactiveRecognitionPlannedObligationLocked(db,own,{retain:null,current:ctx})),[clean]);
  assert.deepEqual(await within(owner,db=>cancelInactiveRecognitionPlannedObligationLocked(db,own,{retain:null,current:ctx})),[]);
  const rows=(await pg.owner.query(`SELECT t.id,t.state,t.execution_token,(c.request_id IS NOT NULL) AS tombstone
    FROM finance.analyzer_task_request t LEFT JOIN finance.analyzer_task_cancel c ON (c.user_id,c.request_id)=(t.user_id,t.id)
    WHERE t.user_id=$1 AND t.id=ANY($2::uuid[]) ORDER BY t.id`,[owner,[clean,live,withUsage,oldOther]])).rows;
  assert.deepEqual(rows,[{id:clean,state:'cancelled',execution_token:null,tombstone:true},
    ...[live,withUsage,oldOther].map(id=>({id,state:'pending',execution_token:id,tombstone:false}))]);
  assert.deepEqual(await usage(),before);
});
