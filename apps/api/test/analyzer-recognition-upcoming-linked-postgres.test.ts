import { strict as assert } from 'node:assert';
import { after,before,test } from 'node:test';
import type { PoolClient } from 'pg';
import { calendarDay } from '../../../packages/finance-core/src/budgets.ts';
import { facet,initialSemantics } from '../../../packages/finance-core/src/model.ts';
import type { BankDate,Kind } from '../../../packages/finance-core/src/model.ts';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { prepareFinance,editFinance } from '../src/finance.ts';
import { obligationBook,obligationChange,reconcileObligations } from '../src/obligations.ts';
import { issueRecognitionCatalogSource } from '../src/analyzer-recognition-entity-source.ts';
import { retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { snapshotProof } from '../src/analyzer-recognition-publication-reader.ts';
import { bindRecognitionUpcomingPlannedSource,readRecognitionUpcomingLinkedPaymentsLocked as read } from '../src/analyzer-recognition-upcoming-planned.ts';
import { recognitionDigest,recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
import { postgresFixture } from './postgres.ts';

let pg:Awaited<ReturnType<typeof postgresFixture>>;
const id=(n:number)=>'aaaa0000-0000-4000-8000-'+String(n).padStart(12,'0');
const actor=(label:string,n:number)=>({ownerId:'n39-linked-'+label,chatId:id(n),chatEpoch:id(n+1),generation:id(n+2)});
const own=actor('own',1),foreign=actor('foreign',11),timed=actor('time',21),cancelled=actor('cancel',31);
const [account,term,excess,conditional,outside]=[60,90,91,92,93].map(id) as [string,string,string,string,string];
const text='Какие выплаты предстоят через две недели?',strictText='Какие обязательные платежи предстоят в ближайшие 14 дней?';
const global={revision:0,filter:{},touched:{}},digest='c'.repeat(64),ms=86_400_000;
let timezone:string,sourceOffsetMinutes:number,now:Date,today:string;
const dd=(s:string,n:number)=>new Date(Date.parse(s+'T00:00:00.000Z')+n*ms).toISOString().slice(0,10);
const budget=()=>recognitionWorkBudget(performance.now()+5000);
const fail=(reason:string)=>({status:'unavailable',reason});
const byLabel=<T extends {label:string;dueDate:string}>(all:readonly T[],label:string,due=today)=>all.find(r=>r.label===label&&r.dueDate===due)!;
function instant(at:number):BankDate {return {precision:'instant',instant:new Date(at).toISOString(),sourceOffsetMinutes};}
function one(label:string,amountRubles:string,firstDate:string,kind='mandatory',certainty='confirmed'){
 return {label,amountRubles,firstDate,kind,certainty,repeat:'once'};
}
async function tx<T>(scope:TaskScope,fn:(db:PoolClient)=>Promise<T>, isolation='REPEATABLE READ',locks=true){
 const db=await pg.finance.connect();
 try{
  await db.query(isolation==='REPEATABLE READ'?'BEGIN ISOLATION LEVEL REPEATABLE READ':'BEGIN');
  await db.query("SELECT set_config('app.user_id',$1,true),set_config('lock_timeout','3s',true)",[scope.ownerId]);
  if(locks)await prepareFinance(db,scope.ownerId);
  const result=await fn(db);await db.query('COMMIT');return result;
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
async function seed(scope:TaskScope){
 const u=scope.ownerId;
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic N39 linked',$2,true,now(),now())",[u,u+'@example.test']);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[u]);
 await pg.owner.query('INSERT INTO finance.workspace(user_id,generation,marketplace_catalog_initialized,bank_events_repaired,classifier_dictionary_initialized) VALUES($1,$2,true,true,true)',[u,scope.generation]);
 await pg.owner.query('INSERT INTO finance.analyzer_chat(user_id,id,epoch) VALUES($1,$2,$3)',[u,scope.chatId,scope.chatEpoch]);
 await pg.owner.query('INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,$2)',[u,timezone]);
 await pg.owner.query('INSERT INTO finance.analyzer_globals(user_id,generation,revision,snapshot) VALUES($1,$2,0,$3)',[u,scope.generation,global]);
 await tx(scope,db=>db.query("INSERT INTO finance.account(user_id,id,bank_id,system_name,display_name,account_type) VALUES($1,$2,'tbank','Synthetic bank','Synthetic bank','bank_account')",[u,account]));
}
async function add(scope:TaskScope,key:string,entry:object){
 await tx(scope,db=>obligationChange(db,scope.ownerId,{kind:'save',generation:scope.generation,id:key,revision:null,enabled:true,entry}));
}
async function operation(scope:TaskScope,n:number,date:BankDate,minor:string,imported=false,kind:Kind='purchase',
 original?:{minor:string;currency:string}){
 const uid=scope.ownerId,operationId=id(n),obs=id(n+200),row=id(n+300),file=id(n+400),batch=id(n+500);
 await tx(scope,async db=>{
  await db.query('INSERT INTO finance.transaction(user_id,id,source_observation_id,semantics) VALUES($1,$2,$3,$4)',
   [uid,operationId,obs,initialSemantics(kind,'Private synthetic operation '+n,minor)]);
  await db.query(`INSERT INTO finance.source_observation(user_id,id,transaction_id,account_id,operation_date,posted_date,amount_minor,currency,
   source_kind,merchant_text,description,bank_category,versions,import_row_id,operation_amount_minor,operation_currency)
   VALUES($1,$2,$3,$4,$5,NULL,$6,'RUB',$9,'Private raw','Sensitive raw','', $7,$8,$10,$11)`,
   [uid,obs,operationId,account,date,minor,{parser:'synthetic',normalizer:'synthetic',sanitizer:'synthetic'},imported?row:null,kind,
    original?.minor??null,original?.currency??null]);
  await db.query('INSERT INTO finance.observation_account(user_id,observation_id,account_id) VALUES($1,$2,$3)',[uid,obs,account]);
  if(imported){
   await db.query(`INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status)
    SELECT user_id,$2,generation,key_version,$3,'{}','completed' FROM finance.workspace WHERE user_id=$1`,[uid,batch,digest]);
   await db.query("INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked) VALUES($1,$2,$3,1,'tbank',$4,1,false)",[uid,file,batch,digest]);
   await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
    VALUES($1,$2,$3,1,'imported','created',$4,'bank_account',$5,'debit')`,[uid,row,file,obs,digest]);
  }
  await db.query('UPDATE finance.workspace SET revision=revision+1 WHERE user_id=$1',[uid]);
 });
 return {operationId,obs,row,file,batch};
}
async function link(scope:TaskScope,key:string,dueDate:string,operationId:string){
 await tx(scope,async db=>{
  const book=await obligationBook(db,scope.ownerId,scope.generation),row=book.entries.find(x=>x.id===key)!;
  const actual=await reconcileObligations(db,scope.ownerId,[row],dueDate,dueDate,dueDate);
  const candidate=actual.candidates.find(x=>x.id===operationId);assert.ok(candidate,'fixture uses actual reconciliation, not an asserted payment boolean');
  await obligationChange(db,scope.ownerId,{kind:'match',generation:scope.generation,id:key,revision:row.revision,dueDate,operationId,fingerprint:candidate.fingerprint});
 });
}
async function basis(scope:TaskScope,delta:JsonObject={}):Promise<JsonObject>{
 const row=(await pg.owner.query(`SELECT w.revision::text,c.erasure_revision::text AS erase,s.epoch::text AS "accessRevision",
   p.timezone,clock_timestamp() AS current FROM finance.workspace w JOIN finance.analyzer_chat c USING(user_id)
   JOIN identity.security_state s USING(user_id) JOIN finance.assistant_profile p USING(user_id) WHERE w.user_id=$1 AND c.id=$2`,[scope.ownerId,scope.chatId])).rows[0];
 return {...scope,dataRevision:row.revision,accessRevision:row.accessRevision,erasureRevision:row.erase,globalRevision:0,
  ...snapshotProof(global,0),timezone:row.timezone,asOf:row.current.toISOString(),checkpointMac:null,checkpointHead:null,
  registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,...delta};
}
function issued(query:string,b:JsonObject){
 const frame={requestId:id(1000),sourceDigest:recognitionDigest(query),basisDigest:recognitionDigest(b)};
 const source=issueRecognitionCatalogSource(frame,query,{catalog:{accounts:[],categories:[],counterparties:[]},
  exactNames:{accounts:new Set(),categories:new Set(),counterparties:new Set()}},budget());
 assert.equal(source.status,'issued');
 const r=bindRecognitionUpcomingPlannedSource(source.source,b,budget());assert.equal(r.status,'proved',query);
 return {source:source.source,proof:r.proof};
}
async function go(scope:TaskScope,b:JsonObject,query=text){
 const {source,proof}=issued(query,b);return tx(scope,db=>read(db,scope,proof,source,b,budget()));
}
const state=async()=> (await pg.owner.query(`SELECT (SELECT count(*)::int FROM finance.analyzer_task_request) AS tasks,
 (SELECT count(*)::int FROM finance.analyzer_message) AS messages,(SELECT count(*)::int FROM finance.assistant_run) AS runs,
 (SELECT count(*)::int FROM commerce.analyzer_request) AS model,(SELECT count(*)::int FROM commerce.ai_cost_reservation) AS cost,
 (SELECT count(*)::int FROM finance.obligation_settlement) AS settlements`)).rows[0];

before(async()=>{
 pg=await postgresFixture();now=(await pg.owner.query('SELECT clock_timestamp() AS now')).rows[0].now;
 // A synthetic future instant on the same local day preserves the real
 // difference between a linked date and an observation already occurring.
 timezone='Europe/Moscow';sourceOffsetMinutes=180;
 if(calendarDay(new Date(+now+10*60_000),timezone)!==calendarDay(now,timezone)){
  timezone='Etc/UTC';sourceOffsetMinutes=0;
 }
 today=calendarDay(now,timezone);
});
after(async()=>await pg?.close());

test('current locked N39 plan binds verified partial and overpayment only to the same due occurrence and own physical files',async()=>{
 await seed(own);await seed(foreign);
 const repeat={...one('План аренды','1000',dd(today,-7)),repeat:'days',interval:7,endDate:dd(today,13)};
 for(const actor of [own,foreign]){
  await add(actor,term,repeat);await add(actor,excess,one('План покупки','300',today,'discretionary'));
  await add(actor,conditional,one('Условный план','200',today,'mandatory','conditional'));
  await add(actor,outside,one('Вне окна','800',dd(today,14)));
 }
 const parent=await operation(own,110,instant(+now-12*60*60_000),'-40000',true);
 const over=await operation(own,111,instant(+now-60_000),'-50000');
 const previous=await operation(own,112,instant(+now-60_000),'-25000');
 const hidden=await operation(own,113,instant(+now-60_000),'-15000');
 const other=await operation(foreign,110,instant(+now-60_000),'-880000');
 await link(own,term,today,parent.operationId);await link(own,excess,today,over.operationId);
 await link(own,term,dd(today,-7),previous.operationId);await link(own,conditional,today,hidden.operationId);
 await link(foreign,term,today,other.operationId);
 const saved=await state(),p=await basis(own),remote=await basis(foreign);
 const result=await go(own,p);assert.equal(result.status,'ephemeral_linked_payments_only');
 assert.deepEqual(result.display.window,{from:today,through:dd(today,13)});
 assert.equal(result.display.historicalForecast,'not_evaluated');assert.equal(result.display.referenceEligible,false);
 assert.ok(result.display.asObservedAt>=String(p.asOf));
 // A same-day older source basis freezes only the civil question; it cannot
 // request the former monetary snapshot or move the server's observation A.
 const currentOld=new Date(+now-1000);
 if(calendarDay(currentOld,timezone)===today){
  const refreshed=await go(own,await basis(own,{asOf:currentOld.toISOString()}));
  assert.equal(refreshed.status,'ephemeral_linked_payments_only');
  assert.ok(refreshed.display.asObservedAt>currentOld.toISOString());
  assert.deepEqual(refreshed.display.rows,result.display.rows);
 }
 assert.deepEqual(byLabel(result.display.rows,'План аренды').payment,{kind:'verified_links_only',observedMinor:'40000',uncoveredByVerifiedPaymentsMinor:'60000'});
 assert.deepEqual(byLabel(result.display.rows,'План аренды',dd(today,7)).payment,{kind:'no_verified_link'});
 assert.deepEqual(byLabel(result.display.rows,'План покупки').payment,{kind:'verified_links_only',observedMinor:'50000',uncoveredByVerifiedPaymentsMinor:'0',overpaymentOnLinksMinor:'20000'});
 assert.deepEqual(byLabel(result.display.rows,'Условный план').payment,{kind:'not_evaluated'});
 assert.equal(result.display.rows.some(r=>r.label==='Вне окна'),false);
 assert.deepEqual(result.lineage.settlements.map(r=>[r.id,r.obligationId,r.dueDate]),[[parent.operationId,term,today],[over.operationId,excess,today]]);
 assert.deepEqual(result.lineage.operations[0]?.observations,[{id:parent.obs,source:'live_import',edge:{observationId:parent.obs,rowId:parent.row,fileId:parent.file,batchId:parent.batch}}]);
 assert.doesNotMatch(JSON.stringify(result.display),/operationId|obligationId|Private raw|Sensitive raw|880000|[0-9a-f]{12}-[0-9a-f]/u);
 const restricted=await go(own,p,strictText);assert.equal(restricted.status,'ephemeral_linked_payments_only');
 assert.equal(restricted.display.rows.some(r=>r.kind==='discretionary'),false);assert.equal(restricted.lineage.settlements.length,1);
 const r=await go(foreign,remote);assert.equal(r.status,'ephemeral_linked_payments_only');
 assert.deepEqual(r.lineage.operations[0]?.observations,[{id:other.obs,source:'no_import_edges'}]);
 assert.deepEqual(byLabel(r.display.rows,'План аренды').payment,{kind:'verified_links_only',observedMinor:'880000',uncoveredByVerifiedPaymentsMinor:'0',overpaymentOnLinksMinor:'780000'});
 const {source,proof}=issued(text,p);
 assert.equal((await tx(foreign,db=>read(db,own,proof,source,p,budget()))).status,'unavailable');
 assert.deepEqual(await tx(own,db=>read(db,own,proof,source,p,budget()),'READ COMMITTED'),fail('current_snapshot_unavailable'));
 assert.deepEqual(await tx(own,db=>read(db,own,proof,source,p,budget()),'REPEATABLE READ',false),fail('current_snapshot_unavailable'));
 assert.deepEqual(await tx(own,db=>read(db,own,structuredClone(proof),source,p,budget())),fail('source_unproved'));
 retireRecognitionExtractionSource(source);
 assert.deepEqual(await tx(own,db=>read(db,own,proof,source,p,budget())),fail('source_unproved'));
 const changedBasis:JsonObject[]=[{asOf:new Date(+now-ms).toISOString()},{asOf:new Date(+now+ms).toISOString()},{chatEpoch:id(416)},
   {erasureRevision:'1'},{accessRevision:'1'},{dataRevision:'0'},{timezone:'America/New_York'},{globalSnapshotDigest:'e'.repeat(64)}];
 for(const change of changedBasis)
  assert.deepEqual(await go(own,await basis(own,change)),fail('current_snapshot_unavailable'));
 assert.deepEqual(await state(),saved);
});

test('multiple RUB-booked links stay with the exact same-day due, not its equal-value sibling or future recurrence',async()=>{
 const split=actor('independent-due-links',170),uid=split.ownerId,next=dd(today,1);
 await seed(split);
 const alpha='Первый план',beta='Второй план';
 for(const [id,label] of [[term,alpha],[excess,beta]] as const)
  await add(split,id,{...one(label,'1000.01',today),repeat:'days',interval:1,endDate:next});
 // The imported payment happened on an earlier day. Its original foreign
 // amount is metadata, not the booked RUB contribution or a new FX estimate.
 const first=await operation(split,175,instant(+now-35*60*60_000),'-40007',true,'purchase',{minor:'-777',currency:'USD'});
 const second=await operation(split,176,instant(+now-1000),'-34994');
 const over=await operation(split,177,instant(+now-2000),'-100015');
 const unrelated=await operation(split,178,instant(+now-3000),'-25000');
 await link(split,term,today,first.operationId);
 await link(split,term,today,second.operationId);
 await link(split,excess,today,over.operationId);
 const booked=(await pg.owner.query(`SELECT currency,amount_minor,operation_currency,operation_amount_minor FROM
   finance.source_observation WHERE (user_id,id)=($1,$2)`,[uid,first.obs])).rows[0];
 assert.deepEqual(booked,{currency:'RUB',amount_minor:'-40007',operation_currency:'USD',operation_amount_minor:'-777'});
 const snapshot=async()=>({effects:await state(),rows:(await pg.owner.query(`SELECT revision::text,
   (SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) FROM finance.obligation o WHERE o.user_id=w.user_id) AS schedules,
   (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM finance.obligation_settlement s WHERE s.user_id=w.user_id) AS links,
   (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM finance.transaction t WHERE t.user_id=w.user_id) AS operations,
   (SELECT jsonb_agg(to_jsonb(o) ORDER BY o.id) FROM finance.source_observation o WHERE o.user_id=w.user_id) AS observations
   FROM finance.workspace w WHERE w.user_id=$1`,[uid])).rows[0]});
 const checked=async(p:JsonObject)=>{
  const before=await snapshot(),result=await go(split,p,strictText);
  assert.deepEqual(await snapshot(),before,'temporary read neither writes finance nor generates analyzer/commercial state');
  assert.equal(result.status,'ephemeral_linked_payments_only');
  assert.deepEqual(result.display.window,{from:today,through:dd(today,13)});
  assert.equal(result.display.quality,'partial');assert.equal(result.display.referenceEligible,false);
  assert.equal(result.display.historicalForecast,'not_evaluated');
  assert.match(result.display.notice,/не означает долг; отсутствие связи не означает неоплату/u);
  assert.equal(result.display.rows.length,4);
  for(const label of [alpha,beta]){
   assert.equal(byLabel(result.display.rows,label).plannedMinor,'100001');
   assert.equal(byLabel(result.display.rows,label,next).plannedMinor,'100001');
   assert.deepEqual(byLabel(result.display.rows,label,next).payment,{kind:'no_verified_link'});
  }
  assert.deepEqual(byLabel(result.display.rows,beta).payment,
   {kind:'verified_links_only',observedMinor:'100015',uncoveredByVerifiedPaymentsMinor:'0',overpaymentOnLinksMinor:'14'});
  for(const raw of [uid,term,excess,first.operationId,second.operationId,over.operationId,unrelated.operationId,
   first.obs,first.file,first.batch,'Private raw','USD','"-777"','"777"','totalMinor','amountDue'])
   assert.equal(JSON.stringify(result.display).includes(raw),false);
  return result;
 };
 const beforeUnlink=await basis(split),full=await checked(beforeUnlink);
 assert.deepEqual(byLabel(full.display.rows,alpha).payment,
  {kind:'verified_links_only',observedMinor:'75001',uncoveredByVerifiedPaymentsMinor:'25000'});
 const firstDate=calendarDay(new Date(+now-35*60*60_000),timezone);
 assert.ok(firstDate<today);
 assert.deepEqual(full.lineage.settlements.map(({id,obligationId,dueDate,verified})=>[id,obligationId,dueDate,verified]),
  [[first.operationId,term,today,true],[second.operationId,term,today,true],[over.operationId,excess,today,true]]);
 assert.equal(full.lineage.settlements[0]?.actualDate,firstDate);
 assert.deepEqual(full.lineage.operations.map(o=>o.id).sort(),[first.operationId,second.operationId,over.operationId]);
 const unlink=(operationId:string)=>tx(split,db=>obligationChange(db,uid,{kind:'unlink',generation:split.generation,id:term,revision:'0',dueDate:today,operationId}));
 await unlink(first.operationId);
 assert.deepEqual(await go(split,beforeUnlink,strictText),fail('current_snapshot_unavailable'));
 const afterFirst=await checked(await basis(split));
 assert.deepEqual(byLabel(afterFirst.display.rows,alpha).payment,
  {kind:'verified_links_only',observedMinor:'34994',uncoveredByVerifiedPaymentsMinor:'65007'});
 assert.deepEqual(afterFirst.lineage.settlements.map(s=>s.id),[second.operationId,over.operationId]);
 await unlink(second.operationId);
 const afterBoth=await checked(await basis(split));
 assert.deepEqual(byLabel(afterBoth.display.rows,alpha).payment,{kind:'no_verified_link'});
 assert.deepEqual(afterBoth.lineage.settlements.map(s=>s.id),[over.operationId]);
 assert.deepEqual(afterBoth.lineage.operations.map(o=>o.id),[over.operationId]);
});

test('actual date alone cannot certify day-only or same-day future instant; stale matches and unlink never mean unpaid',async()=>{
 await seed(timed);
 await add(timed,term,one('Условие срока','1000',today));
 const a=await operation(timed,120,instant(+now-60_000),'-40000');
 const d=await operation(timed,121,{precision:'day',date:today,time:'08:03:00'},'-19000');
 const f=await operation(timed,122,instant(+now+8*60_000),'-20000');
 for(const o of [a,d,f])await link(timed,term,today,o.operationId);
 const first=await basis(timed),checked=await go(timed,first);assert.equal(checked.status,'ephemeral_linked_payments_only');
 assert.deepEqual(byLabel(checked.display.rows,'Условие срока').payment,{kind:'some_verified_links',observedMinor:'40000'});
 await tx(timed,async db=>{
  const w=await prepareFinance(db,timed.ownerId);
  await editFinance(db,timed.ownerId,{actionId:id(1001),generation:w.generation,revision:w.revision,intent:{kind:'operation',id:a.operationId,patch:{analyticsOverride:'exclude'}}});
 });
 const stale=await go(timed,await basis(timed));assert.equal(stale.status,'ephemeral_linked_payments_only');
 assert.deepEqual(byLabel(stale.display.rows,'Условие срока').payment,{kind:'unverified_links'});
 assert.deepEqual(await go(timed,first),fail('current_snapshot_unavailable'));
 await tx(timed,async db=>{
  for(const o of [a,d,f])await obligationChange(db,timed.ownerId,{kind:'unlink',generation:timed.generation,id:term,revision:'0',dueDate:today,operationId:o.operationId});
 });
 const after=await go(timed,await basis(timed));assert.equal(after.status,'ephemeral_linked_payments_only');
 assert.deepEqual(byLabel(after.display.rows,'Условие срока').payment,{kind:'no_verified_link'});assert.deepEqual(after.lineage.operations,[]);
});

test('retired or missing applicable file does not leave a combined monetary result or fallback',async()=>{
 await seed(cancelled);await add(cancelled,term,one('Отозванный файл','1000',today));
 assert.deepEqual((await pg.owner.query(`SELECT has_table_privilege('finance_api','finance.source_observation','UPDATE') AS update_observation,
   has_table_privilege('finance_api','finance.ingestion_row','UPDATE') AS update_import`)).rows[0],{update_observation:false,update_import:true});
 const linkSource=await operation(cancelled,130,instant(+now-4000),'-39900',true);
 await link(cancelled,term,today,linkSource.operationId);
 const before=await go(cancelled,await basis(cancelled));assert.equal(before.status,'ephemeral_linked_payments_only');
 assert.deepEqual(byLabel(before.display.rows,'Отозванный файл').payment,{kind:'verified_links_only',observedMinor:'39900',uncoveredByVerifiedPaymentsMinor:'60100'});
 // A formerly imported row disappears from the current provenance even if a
 // supervised fixture transaction did not advance workspace or physical ID.
 const p=await basis(cancelled),{source,proof}=issued(text,p),older=await pg.finance.connect();
 try{
  await older.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  await older.query("SELECT set_config('app.user_id',$1,true)",[cancelled.ownerId]);
  assert.equal((await older.query('SELECT status FROM finance.ingestion_row WHERE (user_id,id)=($1,$2)',
   [cancelled.ownerId,linkSource.row])).rows[0].status,'imported');
  await tx(cancelled,db=>db.query(`UPDATE finance.ingestion_row SET status='issue',issue='IMPORT_INVALIDATED',outcome=NULL,
   observation_id=NULL,alias_hmac=NULL WHERE (user_id,id)=($1,$2)`,[cancelled.ownerId,linkSource.row]));
  for(const name of ['access-cycle:','finance-workspace:'])await older.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[name+cancelled.ownerId]);
  assert.deepEqual(await read(older,cancelled,proof,source,p,budget()),fail('current_snapshot_unavailable'));
 }finally{await older.query('ROLLBACK');older.release();}
 assert.deepEqual(await go(cancelled,await basis(cancelled)),fail('payment_lineage_unavailable'));
 // Reinstate only the synthetic row to exercise the separate file revocation.
 await tx(cancelled,db=>db.query(`UPDATE finance.ingestion_row SET status='imported',issue=NULL,outcome='created',
   observation_id=$3,alias_hmac=$4 WHERE (user_id,id)=($1,$2)`,[cancelled.ownerId,linkSource.row,linkSource.obs,digest]));

 await tx(cancelled,db=>db.query('UPDATE finance.ingestion_file SET cancelled_at=clock_timestamp(),file_hmac=NULL WHERE (user_id,id)=($1,$2)',[cancelled.ownerId,linkSource.file]));
 const snapshot=await state();
 assert.deepEqual(await go(cancelled,await basis(cancelled)),fail('payment_lineage_unavailable'));
 assert.deepEqual(await state(),snapshot);
});

test('current money cannot come from an older repeatable snapshot taken before the workspace lock',async()=>{
 const race=actor('older-snapshot',41);await seed(race);await add(race,term,one('План при отвязке','1000',today));
 const op=await operation(race,140,instant(+now-120_000),'-20000');await link(race,term,today,op.operationId);
 const earlier=await basis(race),{source,proof}=issued(text,earlier);
 const old=await pg.finance.connect();
 try{
  await old.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  await old.query("SELECT set_config('app.user_id',$1,true)",[race.ownerId]);
  assert.equal((await old.query('SELECT revision::text FROM finance.workspace WHERE user_id=$1',[race.ownerId])).rows[0].revision,earlier.dataRevision);
  await tx(race,db=>obligationChange(db,race.ownerId,{kind:'unlink',generation:race.generation,id:term,revision:'0',dueDate:today,operationId:op.operationId}));
  // Simulate ordinary ordered locks acquired after the adverse snapshot;
  // there is no initialization/writing call in the candidate itself.
  for(const name of ['access-cycle:','finance-workspace:'])await old.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[name+race.ownerId]);
  assert.deepEqual(await read(old,race,proof,source,earlier,budget()),fail('current_snapshot_unavailable'));
 }finally{await old.query('ROLLBACK');old.release();}
 const fresh=await go(race,await basis(race));assert.equal(fresh.status,'ephemeral_linked_payments_only');
 assert.deepEqual(byLabel(fresh.display.rows,'План при отвязке').payment,{kind:'no_verified_link'});
});

test('a relevant unverified duplicate or future-dated observation cannot certify even a stored payment match',async()=>{
 const second=actor('unproved-witness',51);await seed(second);await add(second,term,one('Сомнительный источник','1000',today));
 const source=await operation(second,150,instant(+now-120_000),'-20000');
 const possible=await operation(second,151,instant(+now-120_001),'-20000');
 await link(second,term,today,source.operationId);
 await tx(second,db=>db.query(`INSERT INTO finance.duplicate_candidate(user_id,id,left_id,right_id)
  VALUES($1,$2,$3,$4)`,[second.ownerId,id(1030),source.operationId,possible.operationId]));
 assert.deepEqual(await go(second,await basis(second)),fail('payment_lineage_unavailable'));
 await tx(second,db=>db.query('DELETE FROM finance.duplicate_candidate WHERE (user_id,id)=($1,$2)',[second.ownerId,id(1030)]));
 assert.equal((await go(second,await basis(second))).status,'ephemeral_linked_payments_only');
 await pg.owner.query('UPDATE finance.source_observation SET observed_at=clock_timestamp()+interval \'1 hour\' WHERE (user_id,id)=($1,$2)',[second.ownerId,source.obs]);
 assert.deepEqual(await go(second,await basis(second)),fail('payment_lineage_unavailable'));
});

test('credit-card repayment keeps the existing cross-operation fingerprint barrier instead of projecting a truncated graph',async()=>{
 const credit=actor('credit-graph',71);await seed(credit);await add(credit,term,one('План погашения карты','900',today));
 await tx(credit,db=>db.query("UPDATE finance.account SET account_type='credit_card' WHERE (user_id,id)=($1,$2)",[credit.ownerId,account]));
 const repayment=await operation(credit,155,instant(+now-120_000),'-25000',false,'credit_card_repayment');
 await link(credit,term,today,repayment.operationId);
 const initial=await go(credit,await basis(credit));
 assert.equal(initial.status,'ephemeral_linked_payments_only');
 assert.deepEqual(byLabel(initial.display.rows,'План погашения карты').payment,
  {kind:'verified_links_only',observedMinor:'25000',uncoveredByVerifiedPaymentsMinor:'65000'});
 // This independent card purchase changes canonical reviewReasons and hence
 // the saved payment fingerprint, even though its ID is not a payment edge.
 await operation(credit,156,instant(+now-90_000),'-70000');
 const changed=await go(credit,await basis(credit));
 assert.equal(changed.status,'ephemeral_linked_payments_only');
 assert.deepEqual(byLabel(changed.display.rows,'План погашения карты').payment,{kind:'unverified_links'});
 assert.equal(changed.lineage.settlements[0]?.verified,false);
});

test('scoped projection resolves all owned calendar evidence and the exact category for the saved fingerprint',async()=>{
 const inherited=actor('canonical-inputs',81);await seed(inherited);
 await add(inherited,term,one('План с доступной категорией','1000',today));
 const at=new Date(+now-120_000).toISOString(),category=id(850),secondObservation=id(851);
 const payment=await operation(inherited,157,{precision:'instant',instant:at,sourceOffsetMinutes:null},'-60000');
 await tx(inherited,async db=>{
  await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,'Учебная категория','expense')",[inherited.ownerId,category]);
  const semantics=initialSemantics('purchase','Private synthetic operation 157','-60000');
  semantics.category=facet(category,'user',true);
  await db.query('UPDATE finance.transaction SET semantics=$3 WHERE (user_id,id)=($1,$2)',[inherited.ownerId,payment.operationId,semantics]);
  await db.query(`INSERT INTO finance.source_observation(user_id,id,transaction_id,account_id,operation_date,posted_date,amount_minor,currency,
   source_kind,merchant_text,description,bank_category,versions) SELECT user_id,$3,transaction_id,account_id,$4,posted_date,amount_minor,currency,
   source_kind,merchant_text,description,bank_category,versions FROM finance.source_observation WHERE (user_id,id)=($1,$2)`,
   [inherited.ownerId,payment.obs,secondObservation,{precision:'instant',instant:at,sourceOffsetMinutes}]);
  await db.query('UPDATE finance.workspace SET revision=revision+1 WHERE user_id=$1',[inherited.ownerId]);
 });
 await link(inherited,term,today,payment.operationId);
 const confirmed=await go(inherited,await basis(inherited));
 assert.equal(confirmed.status,'ephemeral_linked_payments_only');
 assert.deepEqual(byLabel(confirmed.display.rows,'План с доступной категорией').payment,
  {kind:'verified_links_only',observedMinor:'60000',uncoveredByVerifiedPaymentsMinor:'40000'});
 assert.deepEqual(confirmed.lineage.operations[0]?.observations.map(s=>s.id),[payment.obs,secondObservation]);
 await tx(inherited,async db=>{
  await db.query("UPDATE finance.category SET role='income' WHERE (user_id,id)=($1,$2)",[inherited.ownerId,category]);
  await db.query('UPDATE finance.workspace SET revision=revision+1 WHERE user_id=$1',[inherited.ownerId]);
 });
 const stale=await go(inherited,await basis(inherited));
 assert.equal(stale.status,'ephemeral_linked_payments_only');
 assert.deepEqual(byLabel(stale.display.rows,'План с доступной категорией').payment,{kind:'unverified_links'});
});
