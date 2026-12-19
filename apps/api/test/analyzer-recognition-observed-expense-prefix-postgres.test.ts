import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import test from 'node:test';
import {proveRecognitionObservedPrefixWindow,readCurrentRecognitionObservedExpensePrefix,recognitionObservedPrefixMembership}
 from '../src/analyzer-recognition-observed-expense-prefix.ts';
import {acceptAccount,acceptObservation,commitFinance,editFinance,importEpoch,prepareFinance,previewFinance} from '../src/finance.ts';
import type {BankDate,Kind} from '../../../packages/finance-core/src/model.ts';
import {postgresFixture} from './postgres.ts';

const tz='Europe/Moscow',hour=3_600_000;
const iso=(n:number)=>new Date(n).toISOString();
const instant=(stamp:string,sourceOffsetMinutes:number|null=180):BankDate=>({precision:'instant',instant:stamp,sourceOffsetMinutes});
type Pg=Awaited<ReturnType<typeof postgresFixture>>;
type Scope=Parameters<typeof readCurrentRecognitionObservedExpensePrefix>[1];
async function within<T>(pg:Pg,owner:string|null,f:(db:PoolClient)=>Promise<T>){
 const db=await pg.finance.connect();
 try{await db.query('BEGIN');if(owner)await db.query("SELECT set_config('app.user_id',$1,true)",[owner]);
  const result=await f(db);await db.query('COMMIT');return result;
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
async function actor(pg:Pg,owner:string,timezone=tz){
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic prefix',$2,true,now(),now())",[owner,owner+'@example.test']);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[owner]);
 const account=randomUUID();
 await within(pg,owner,async db=>{
  const w=await prepareFinance(db,owner);
  await acceptAccount(db,owner,importEpoch({generation:w.generation,keyVersion:w.key_version}),{id:account,bankId:'test-bank',type:'bank_account',systemName:'Synthetic'});
  await db.query('INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,$2)',[owner,timezone]);
 });
 return {owner,account,timezone};
}
type Actor=Awaited<ReturnType<typeof actor>>;
type Source=readonly [string,BankDate,string,Kind?];
async function seed(pg:Pg,{owner,account}:Actor,rows:readonly Source[],posted:string){
 const ids=new Map<string,string>();
 await within(pg,owner,async db=>{
  const w=await prepareFinance(db,owner);
  for(const [key,operationDate,amountMinor,kind='purchase'] of rows){
   const {transactionId}=await acceptObservation(db,owner,importEpoch({generation:w.generation,keyVersion:w.key_version}),randomUUID(),null,
    {accountId:account,operationDate,postedDate:instant(posted),amountMinor,
    currency:'RUB',merchantText:'Synthetic purchase',description:'Synthetic',bankCategory:'Synthetic',
    versions:{parser:'synthetic',normalizer:'1',sanitizer:'1'},bankRefHmac:null},kind);
   ids.set(key,transactionId);
  }
 });
 return ids;
}
async function windowSeed(pg:Pg){
 const row=(await pg.owner.query<{point:Date;from:string;start:Date}>(`WITH a AS MATERIALIZED(SELECT clock_timestamp() AS point),
 d AS (SELECT point,((point AT TIME ZONE $1)::date-1) AS civil FROM a)
 SELECT point,to_char(civil,'YYYY-MM-DD') AS "from",civil::timestamp AT TIME ZONE $1 AS start FROM d`,[tz])).rows[0]!;
 return {point:row.point.getTime(),from:row.from,start:row.start.getTime()};
}
async function scope(pg:Pg,{owner,timezone}:Actor,from:string):Promise<Scope>{
 const q=(await pg.owner.query(`SELECT w.generation,w.revision::text,w.config_revision::text,s.epoch::text
  FROM finance.workspace w JOIN identity.security_state s USING (user_id) WHERE w.user_id=$1`,[owner])).rows[0];
 return {ownerId:owner,generation:q.generation,dataRevision:q.revision,configRevision:q.config_revision,accessRevision:q.epoch,timezone,from};
}
const read=(pg:Pg,b:Scope,owner:string|null=b.ownerId)=>within(pg,owner,async db=>{
 if(owner)await prepareFinance(db,owner);
 return readCurrentRecognitionObservedExpensePrefix(db,b);
});
const refused=(reason:string)=>({status:'unavailable',reason});

test('current PostgreSQL snapshot uses locked profile and UTC operation instants, never submitted A or posted date',async t=>{
 const pg=await postgresFixture();t.after(()=>pg.close());
 const u=await actor(pg,'observed-expense-prefix'),foreign=await actor(pg,'observed-expense-foreign');
 const empty=await actor(pg,'observed-expense-empty'),noTime=await actor(pg,'observed-expense-no-time');
 const frame=await windowSeed(pg),posted=iso(frame.point+4*hour),seen=iso(frame.point-1000);
 const ids=await seed(pg,u,[
  ['pre-day',instant(iso(frame.start-1)),'-40000'],
  ['local-start',instant(iso(frame.start)),'-120000'],
  ['source-previous-day',instant(iso(frame.start+15*60_000),-300),'-2000'],
  ['source-offset-unknown',instant(iso(frame.start+20*60_000),null),'-3000'],
  ['well-before-cutoff',instant(iso(frame.point-hour)),'-30000'],
  ['recent-observation',instant(seen),'-10000'],
  ['future-operation',instant(iso(frame.point+hour)),'-700000'],
  ['undated-clock',{precision:'day',date:frame.from,time:'09:00:00'},'-500000'],
  ['undated',{precision:'day',date:frame.from},'-600000'],
 ],posted);
 await seed(pg,foreign,[['foreign',instant(seen),'-99000000']],posted);
 await seed(pg,noTime,[['precision-day',{precision:'day',date:frame.from},'-88000000'],
  ['future',instant(iso(frame.point+hour)),'-90000000']],posted);
 const b=await scope(pg,u,frame.from),r=await read(pg,b);
 assert.equal(r.status,'partial');assert.equal(r.totalMinor,'165000');assert.equal(r.count,5);
 assert.equal(r.coverage,'unverified');assert.equal(r.referenceEligible,false);assert.equal(r.unprovedTimeCount,2);
 assert.equal(r.window.timezone,tz);assert.equal(r.window.from,frame.from);assert.equal(r.window.start,iso(frame.start));
 const elapsed=Date.parse(r.window.asOf)-frame.point;
 assert.ok(elapsed>=0&&elapsed<hour,'the cutoff comes from the live database rather than a historical input');
 assert.equal(r.window.through,iso(Date.parse(r.window.asOf)+3*hour).slice(0,10));
 assert.deepEqual(r.contributorIds,['local-start','source-previous-day','source-offset-unknown','well-before-cutoff','recent-observation'].map(k=>ids.get(k)!).sort());
 const otherDbZone=await within(pg,u.owner,async db=>{
  await prepareFinance(db,u.owner);
  await db.query("SET LOCAL TIME ZONE 'America/New_York'");
  return readCurrentRecognitionObservedExpensePrefix(db,b);
 });
 assert.equal(otherDbZone.status,'partial');assert.equal(otherDbZone.totalMinor,r.totalMinor);
 assert.deepEqual(otherDbZone.contributorIds,r.contributorIds);
 assert.equal(otherDbZone.window.start,r.window.start);assert.equal(otherDbZone.window.timezone,tz);
 assert.ok(otherDbZone.window.asOf>=r.window.asOf);
 assert.deepEqual(await read(pg,b,foreign.owner),refused('scope_unverified'));
 assert.deepEqual(await read(pg,b,null),refused('scope_unverified'));
 assert.deepEqual(await within(pg,u.owner,db=>readCurrentRecognitionObservedExpensePrefix(db,b)),refused('scope_unverified'),
  'RLS setting alone does not establish ordered access/workspace ownership');
 const admin=await pg.owner.connect();
 try{assert.deepEqual(await readCurrentRecognitionObservedExpensePrefix(admin,b),refused('scope_unverified'));}finally{admin.release();}
 for(const bad of [{timezone:'Etc/UTC'},{configRevision:'900001'},{accessRevision:'200'},{generation:randomUUID()},
  {asOf:iso(frame.point-48*hour)},{asOf:'2099-01-01T00:00:00.000Z'}]){
  assert.deepEqual(await read(pg,{...b,...bad}),refused('scope_unverified'));
 }
 assert.deepEqual(await read(pg,{...b,from:'2099-01-01'}),refused('calendar_unverified'));
 assert.deepEqual(await read(pg,await scope(pg,empty,frame.from)),{...refused('no_nonzero_observation'),unprovedTimeCount:0});
 assert.deepEqual(await read(pg,await scope(pg,noTime,frame.from)),{...refused('no_nonzero_observation'),unprovedTimeCount:1});
 assert.deepEqual(await scope(pg,u,frame.from),b);
 for(const table of ['finance.assistant_run','finance.analyzer_message','commerce.ai_cost_reservation'])
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM '+table+' WHERE user_id=$1',[u.owner])).rows[0].n,0);
});

test('current prefix refuses affected future links, splits, post-snapshot observations and forward corrections',async t=>{
 const pg=await postgresFixture();t.after(()=>pg.close());
 const u=await actor(pg,'observed-expense-deps'),frame=await windowSeed(pg);
 const seen=instant(iso(frame.point-hour)),future=instant(iso(frame.point+hour)),posted=iso(frame.point);
 const ids=await seed(pg,u,[['purchase',seen,'-1200'],['unrelated',seen,'-600'],['future-refund',future,'400','refund']],posted);
 const pid=ids.get('purchase')!,link=randomUUID(),component=randomUUID();
 const b=await scope(pg,u,frame.from),r=await read(pg,b);
 assert.equal(r.status,'partial');assert.equal(r.totalMinor,'1800');
 await pg.owner.query(`INSERT INTO finance.link(user_id,id,source_id,target_id,kind,amount_minor,status,confidence,created_by)
  VALUES($1,$2,$3,$4,'refund',400,'confirmed',100,'user')`,[u.owner,link,ids.get('future-refund'),pid]);
 assert.deepEqual(await read(pg,b),refused('unsafe_financial_dependency'),'an unversioned future edge cannot affect a visible component');
 await pg.owner.query('DELETE FROM finance.link WHERE user_id=$1 AND id=$2',[u.owner,link]);
 const role=JSON.stringify({value:'expense',source:'user',confidence:100,userVerified:true});
 const cat=JSON.stringify({value:null,source:'user',confidence:100,userVerified:true});
 await pg.owner.query(`INSERT INTO finance.component(user_id,id,transaction_id,type,amount_minor,active,role,category,subcategory)
  VALUES($1,$2,$3,'other',-1200,true,$4,$5,$5)`,[u.owner,component,pid,role,cat]);
 assert.deepEqual(await read(pg,b),refused('unsafe_financial_dependency'));
 await pg.owner.query('DELETE FROM finance.component WHERE user_id=$1 AND id=$2',[u.owner,component]);
 const storedAt=(await pg.owner.query('SELECT observed_at::text FROM finance.source_observation WHERE user_id=$1 AND transaction_id=$2',[u.owner,pid])).rows[0].observed_at;
 await pg.owner.query('UPDATE finance.source_observation SET observed_at=$3 WHERE user_id=$1 AND transaction_id=$2',[u.owner,pid,iso(frame.point+hour)]);
 assert.deepEqual(await read(pg,b),refused('source_unverified'),'the current source cannot be visible after the database cutoff');
 await pg.owner.query('UPDATE finance.source_observation SET observed_at=$3 WHERE user_id=$1 AND transaction_id=$2',[u.owner,pid,storedAt]);
 await within(pg,u.owner,async db=>{
  const w=await prepareFinance(db,u.owner);
  await acceptObservation(db,u.owner,importEpoch({generation:w.generation,keyVersion:w.key_version}),randomUUID(),pid,
   {accountId:u.account,operationDate:future,postedDate:seen,amountMinor:'-1200',
    currency:'RUB',merchantText:'Synthetic purchase correction',description:'Synthetic',bankCategory:'Synthetic',
    versions:{parser:'synthetic',normalizer:'1',sanitizer:'1'},bankRefHmac:null},'purchase');
 });
 assert.deepEqual(await read(pg,b),refused('scope_unverified'));
 const next=await scope(pg,u,frame.from),p=await read(pg,next);
 assert.equal(p.status,'partial');assert.equal(p.totalMinor,'600');
 assert.deepEqual(p.contributorIds,[ids.get('unrelated')],'a superseded earlier observation cannot resurrect the future operation');
 await pg.owner.query('UPDATE finance.transaction SET corrections=$3 WHERE user_id=$1 AND id=$2',
  [u.owner,pid,JSON.stringify({operationDate:seen})]);
 assert.deepEqual(await read(pg,next),refused('source_unverified'),'moving a future source into the prefix needs separate proof');
});

test('real canonical merge of an in-window purchase cannot silently disappear before the subset guard',async t=>{
 const pg=await postgresFixture();t.after(()=>pg.close());
 const owner=await actor(pg,'observed-expense-merge'),frame=await windowSeed(pg),seen=instant(iso(frame.point-hour));
 const ids=await seed(pg,owner,[['one',seen,'-1200'],['two',seen,'-1200'],['unrelated',seen,'-600']],iso(frame.point));
 const ordered=[ids.get('one')!,ids.get('two')!].sort(),[left,right]=ordered,pair=randomUUID(),actionId=randomUUID();
 assert.equal((await pg.owner.query("INSERT INTO finance.duplicate_candidate(user_id,id,left_id,right_id,status) VALUES($1,$2,$3,$4,'candidate')",
  [owner.owner,pair,left,right])).rowCount,1);
 const b=await scope(pg,owner,frame.from);
 await within(pg,owner.owner,async db=>{
  const preview=await previewFinance(db,owner.owner,{actionId,generation:b.generation,revision:b.dataRevision,
   intent:{kind:'merge_duplicate',id:pair,canonicalId:left,sourceSide:'right',choices:{}}});
  assert.equal(preview.status,'previewed');
  const done=await commitFinance(db,owner.owner,{actionId});assert.equal(done.status,'committed');
 });
 const selected=(await pg.owner.query(`SELECT s.transaction_id FROM finance.transaction t JOIN finance.source_observation s
  ON (s.user_id,s.id)=(t.user_id,t.source_observation_id) WHERE (t.user_id,t.id)=($1,$2)`,[owner.owner,left])).rows[0];
 assert.equal(selected.transaction_id,right,'legal canonical row selects the merged child observation');
 assert.deepEqual(await read(pg,await scope(pg,owner,frame.from)),refused('unsafe_financial_dependency'));
});

test('real visibility edit is reflected only at a new database snapshot, not via a historical A',async t=>{
 const pg=await postgresFixture();t.after(()=>pg.close());
 const owner=await actor(pg,'observed-expense-edit'),frame=await windowSeed(pg),seen=instant(iso(frame.point-hour));
 const ids=await seed(pg,owner,[['open',seen,'-1200'],['untouched',seen,'-600']],iso(frame.point));
 const b=await scope(pg,owner,frame.from),old=await read(pg,b);
 assert.equal(old.status,'partial');assert.equal(old.totalMinor,'1800');
 const editId=ids.get('open')!;
 const updatedBefore=(await pg.owner.query('SELECT updated_at::text FROM finance.transaction WHERE user_id=$1 AND id=$2',
  [owner.owner,editId])).rows[0].updated_at;
 const edit=await within(pg,owner.owner,db=>editFinance(db,owner.owner,{actionId:randomUUID(),generation:b.generation,revision:b.dataRevision,
  intent:{kind:'operation',id:editId,patch:{analyticsOverride:'exclude'}}}));
 assert.equal(edit.status,'committed');
 const updatedAfter=(await pg.owner.query('SELECT updated_at::text FROM finance.transaction WHERE user_id=$1 AND id=$2',
  [owner.owner,editId])).rows[0].updated_at;
 assert.equal(updatedAfter,updatedBefore,'normal edit changes effective revision without a separately maintained timestamp');
 assert.deepEqual(await read(pg,b),refused('scope_unverified'));
 const current=await scope(pg,owner,frame.from);
 assert.deepEqual(await read(pg,Object.assign({},current,{asOf:old.window.asOf})),refused('scope_unverified'));
 const fresh=await read(pg,current);assert.equal(fresh.status,'partial');
 assert.equal(fresh.totalMinor,'600');assert.deepEqual(fresh.contributorIds,[ids.get('untouched')]);
 assert.ok(fresh.window.asOf>old.window.asOf);
});

test('pure date boundary checks admit exact UTC endpoints, DST, and reject skipped or folded midnight',()=>{
 const asOf='2026-03-08T16:00:00.000Z',from='2026-03-08';
 const n=proveRecognitionObservedPrefixWindow({timezone:'America/New_York',from,asOf},from,new Date('2026-03-08T05:00:00.000Z'));
 assert.ok(n);const member=recognitionObservedPrefixMembership(n);
 assert.equal(member(instant('2026-03-08T04:59:59.999Z')),false);
 assert.equal(member(instant('2026-03-08T05:00:00.000Z')),true);
 assert.equal(member(instant('2026-03-08T07:00:00.000Z')),true);
 assert.equal(member(instant('2026-03-08T15:59:59.999Z')),true);
 assert.equal(member(instant(asOf)),true);
 assert.equal(member(instant('2026-03-08T16:00:00.001Z')),false);
 assert.equal(member({precision:'day',date:from,time:'09:00:00'}),false);
 assert.equal(proveRecognitionObservedPrefixWindow({timezone:'Pacific/Apia',from:'2011-12-30',asOf:'2011-12-31T12:00:00.000Z'},
  '2012-01-01',new Date('2011-12-30T10:00:00.000Z')),null);
 assert.equal(proveRecognitionObservedPrefixWindow({timezone:'America/Havana',from:'2026-11-01',asOf:'2026-11-01T14:00:00.000Z'},
  '2026-11-01',new Date('2026-11-01T05:00:00.000Z')),null);
});

test('current PostgreSQL snapshot and IANA agree on a real DST start without accepting a historical A',async t=>{
 const pg=await postgresFixture();t.after(()=>pg.close());
 const owner=await actor(pg,'observed-expense-dst','America/New_York'),frame=await windowSeed(pg);
 const year=new Date(frame.point).getUTCFullYear()-1;
 const secondSunday=8+(7-new Date(Date.UTC(year,2,8)).getUTCDay())%7;
 const from=iso(Date.UTC(year,2,secondSunday)).slice(0,10),start=Date.UTC(year,2,secondSunday,5);
 await seed(pg,owner,[['prior',instant(iso(start-1)),'-3000'],['start',instant(iso(start)),'-200'],
  ['spring-forward',instant(iso(start+2*hour)),'-100']],iso(frame.point));
 const found=await read(pg,await scope(pg,owner,from));
 assert.equal(found.status,'partial');assert.equal(found.totalMinor,'300');assert.equal(found.window.start,iso(start));
 assert.ok(Date.parse(found.window.asOf)>=frame.point);
});
