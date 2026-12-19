import { strict as assert } from 'node:assert';
import { after,before,test } from 'node:test';
import type { PoolClient } from 'pg';
import { initialSemantics } from '../../../packages/finance-core/src/model.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import { acceptObservation,commitFinance,financeView,importEpoch,prepareFinance,previewFinance } from '../src/finance.ts';
import { obligationChange,obligationBook,reconcileObligations } from '../src/obligations.ts';
import { readRecognitionReconcileLiveInputsLocked as read } from '../src/analyzer-recognition-obligation-reconcile-live-inputs.ts';
import { snapshotProof } from '../src/analyzer-recognition-publication-reader.ts';
import { postgresFixture } from './postgres.ts';

let pg:Awaited<ReturnType<typeof postgresFixture>>;
const id=(n:number)=>'aaaa0000-0000-4000-8000-'+String(n).padStart(12,'0');
const actor=(ownerId:string,n:number)=>({ownerId,chatId:id(n),chatEpoch:id(n+1),generation:id(n+2)});
const own=actor('cn-actual-own-fixture',1),foreign=actor('cn-actual-other-fixture',11);
const unlinked=actor('cn-actual-unlink-fixture',21),refund=actor('cn-actual-refund-fixture',31);
const timezone='Europe/Moscow',global={revision:0,filter:{},touched:{}};
const [bankAccount,ownTerm,sharedOp,obs,batchId,fileId,rowId]=[70,71,72,73,74,75,76].map(id) as [string,string,string,string,string,string,string];
const fileHmac='c'.repeat(64),due='2026-02-28',actual='2026-03-01',window={from:'2026-02-01',through:'2026-02-28'};
const entry={label:'Private term not an answer',kind:'mandatory',certainty:'confirmed',amountRubles:'1000',firstDate:due,repeat:'once'};
const selection={scope:'all',names:[] as string[],settlementMode:'actual'} as const;
async function within<T>(owner:TaskScope,action:(db:PoolClient)=>Promise<T>,locks=true){
 const db=await pg.finance.connect();
 try{
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.user_id',$1,true),set_config('lock_timeout','3s',true)",[owner.ownerId]);
  if(locks)await prepareFinance(db,owner.ownerId);
  const out=await action(db);await db.query('COMMIT');return out;
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
async function seed(owner:TaskScope,imported:boolean){
 const uid=owner.ownerId;
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic reconcile',$2,true,now(),now())",[uid,uid+'@example.test']);
 await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)",[uid]);
 await pg.owner.query('INSERT INTO finance.workspace(user_id,generation,marketplace_catalog_initialized,bank_events_repaired,classifier_dictionary_initialized) VALUES($1,$2,true,true,true)',[uid,owner.generation]);
 await pg.owner.query('INSERT INTO finance.analyzer_chat(user_id,id,epoch) VALUES($1,$2,$3)',[uid,owner.chatId,owner.chatEpoch]);
 await pg.owner.query('INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,$2)',[uid,timezone]);
 await pg.owner.query('INSERT INTO finance.analyzer_globals(user_id,generation,revision,snapshot) VALUES($1,$2,0,$3)',[uid,owner.generation,global]);
 await within(owner,async db=>{
  await db.query("INSERT INTO finance.account(user_id,id,bank_id,system_name,display_name,account_type) VALUES($1,$2,'tbank','Manual synthetic','Manual synthetic','bank_account')",[uid,bankAccount]);
  await obligationChange(db,uid,{kind:'save',generation:owner.generation,id:ownTerm,revision:null,enabled:true,entry});
  await db.query('INSERT INTO finance.transaction(user_id,id,source_observation_id,semantics) VALUES($1,$2,$3,$4)',
   [uid,sharedOp,obs,initialSemantics('purchase','Never returned private operation','-40000')]);
  const date={precision:'day',date:actual};
  await db.query(`INSERT INTO finance.source_observation(user_id,id,transaction_id,account_id,operation_date,posted_date,amount_minor,currency,
   source_kind,merchant_text,description,bank_category,versions,import_row_id)
   VALUES($1,$2,$3,$4,$5,NULL,-40000,'RUB','purchase','Never returned source','Never returned source','', $6,$7)`,
   [uid,obs,sharedOp,bankAccount,date,{parser:'test',normalizer:'test',sanitizer:'test'},imported?rowId:null]);
  await db.query('INSERT INTO finance.observation_account(user_id,observation_id,account_id) VALUES($1,$2,$3)',[uid,obs,bankAccount]);
  if(imported){
   await db.query(`INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status)
    SELECT user_id,$2,generation,key_version,$3,'{}','completed' FROM finance.workspace WHERE user_id=$1`,[uid,batchId,fileHmac]);
   await db.query("INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked) VALUES($1,$2,$3,1,'tbank',$4,1,false)",[uid,fileId,batchId,fileHmac]);
   await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
    VALUES($1,$2,$3,1,'imported','created',$4,'bank_account',$5,'debit')`,[uid,rowId,fileId,obs,fileHmac]);
  }
  const book=await obligationBook(db,uid,owner.generation),suggested=await reconcileObligations(db,uid,book.entries,due,due,due);
  const link=suggested.candidates.find(x=>x.id===sharedOp);assert.ok(link,'fixture uses actual reconciliation, not an asserted payment boolean');
  await obligationChange(db,uid,{kind:'match',generation:owner.generation,id:ownTerm,revision:'0',dueDate:due,operationId:sharedOp,fingerprint:link.fingerprint});
 });
}
before(async()=>{pg=await postgresFixture();await seed(own,true);await seed(foreign,false);});
after(async()=>{await pg?.close();});
const pinned=async(owner:TaskScope)=>{
 const {rows:[r]}=await pg.owner.query('SELECT revision::text FROM finance.workspace WHERE user_id=$1',[owner.ownerId]);assert.ok(r);
 return {...owner,dataRevision:r.revision as string,accessRevision:'0',erasureRevision:'0',globalRevision:0,timezone,
  globalScope:'unfiltered' as const,globalSnapshotDigest:snapshotProof(global,0).globalSnapshotDigest,asOf:'2026-03-02T10:00:00.000Z'};
};
const go=(db:PoolClient,p:Awaited<ReturnType<typeof pinned>>,w=window)=>read(db,p,w,selection,recognitionWorkBudget(performance.now()+5000));

test('real finance role reads only its own immutable link/source paths, and no lock or a revoked import returns unavailable',async()=>{
 const p=await pinned(own),other=await pinned(foreign);
 assert.equal(await within(own,db=>go(db,p),false),null);
 assert.equal(await within(foreign,db=>go(db,p)),null);
 assert.equal(await within(own,db=>go(db,{...p,chatEpoch:id(18)})),null);
 const authored=await within(own,db=>go(db,p));assert.ok(authored);
 assert.equal(authored.status,'locked_direct_source_inputs_only');
 assert.equal(authored.settlements[0]?.id,sharedOp);
 assert.equal(authored.settlements[0]?.dueInWindow,true);assert.equal(authored.settlements[0]?.actualInWindow,false);
 assert.deepEqual(authored.operations[0]?.observations,[{id:obs,source:'live_import',edge:{observationId:obs,rowId,fileId,batchId}}]);
 const ownOtherWindow=await within(own,db=>go(db,p,{from:actual,through:actual}));
 assert.equal(ownOtherWindow?.settlements[0]?.dueInWindow,false);assert.equal(ownOtherWindow?.settlements[0]?.actualInWindow,true);
 const noCross=await within(foreign,db=>go(db,other));
 assert.deepEqual(noCross?.operations[0]?.observations,[{id:obs,source:'no_import_edges'}]);
 assert.doesNotMatch(JSON.stringify(authored),/Private term|40000|Never returned|amount_minor/u);
 await within(own,db=>db.query('UPDATE finance.ingestion_file SET cancelled_at=clock_timestamp(),file_hmac=NULL WHERE (user_id,id)=($1,$2)',[own.ownerId,fileId]));
 assert.equal(await within(own,db=>go(db,p)),null,'presence of a cancelled import is not the absence of an import');
 assert.deepEqual(await within(foreign,db=>go(db,other)),noCross);
 const effects=(await pg.owner.query(`SELECT (SELECT count(*)::int FROM finance.analyzer_task_request)::int AS requests,
   (SELECT count(*)::int FROM finance.analyzer_message)::int AS messages,(SELECT count(*)::int FROM commerce.analyzer_usage)::int AS usage,
   (SELECT count(*)::int FROM finance.obligation_settlement)::int AS settlements`)).rows[0];
 assert.deepEqual(effects,{requests:0,messages:0,usage:0,settlements:2});
});

test('unlink/relink can reuse byte-identical settlement identity; old revision denies but existing chat retirement does not follow it',async()=>{
 await seed(unlinked,false);
 const uid=unlinked.ownerId,original=await pinned(unlinked),other=await pinned(foreign);
 const before=await within(unlinked,db=>go(db,original)),unrelated=await within(foreign,db=>go(db,other));
 assert.ok(before?.settlements[0]);
 const listener=id(81);
 // Independently retained ordinary text: no forged Recognition, receipt,
 // planned dependency or hypothetical signed application is created here.
 await within(unlinked,db=>db.query(`INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request)
   VALUES($1,$2,$3,'Synthetic unrelated message','{"mode":"unavailable","text":"unchanged fixture metadata"}','{}')`,[uid,listener,unlinked.chatId]));
 const retained=async()=>(await pg.owner.query(`SELECT c.erasure_revision::text,m.answer,
  (SELECT revision::text FROM finance.transaction t WHERE (t.user_id,t.id)=($1,$4)) AS "operationRevision",
  (SELECT revision::text FROM finance.obligation o WHERE (o.user_id,o.id)=($1,$5)) AS "termRevision"
  FROM finance.analyzer_chat c JOIN finance.analyzer_message m ON (m.user_id,m.chat_id)=(c.user_id,c.id)
  WHERE (c.user_id,c.id,m.id)=($1,$2,$3)`,[uid,unlinked.chatId,listener,sharedOp,ownTerm])).rows[0];
 const retainedBefore=await retained();
 const mutation={generation:unlinked.generation,id:ownTerm,revision:'0',dueDate:due,operationId:sharedOp};
 await within(unlinked,db=>obligationChange(db,uid,{...mutation,kind:'unlink'}));
 const afterUnlink=await pinned(unlinked);
 assert.equal(BigInt(afterUnlink.dataRevision),BigInt(original.dataRevision)+1n);
 assert.equal(await within(unlinked,db=>go(db,original)),null);
 const noRecord=await within(unlinked,db=>go(db,afterUnlink));assert.ok(noRecord);
 assert.deepEqual(noRecord.settlements,[]);assert.deepEqual(noRecord.operations,[]);
 assert.deepEqual(await retained(),retainedBefore,'unlink does not retire chats/requests or update physical/term revisions');
 await within(unlinked,async db=>{
  const book=await obligationBook(db,uid,unlinked.generation),list=await reconcileObligations(db,uid,book.entries,due,due,due);
  const relink=list.candidates.find(x=>x.id===sharedOp);assert.ok(relink);
  await obligationChange(db,uid,{...mutation,kind:'match',fingerprint:relink.fingerprint});
 });
 const afterRelink=await pinned(unlinked),fresh=await within(unlinked,db=>go(db,afterRelink));assert.ok(fresh);
 assert.deepEqual(fresh.settlements,before.settlements,'same UUID, due, and raw record digest are not a lifetime');
 assert.deepEqual(fresh.operations,before.operations);assert.notEqual(fresh.pinDigest,before.pinDigest);
 assert.equal(await within(unlinked,db=>go(db,original)),null);
 await within(unlinked,db=>obligationChange(db,uid,{kind:'save',generation:unlinked.generation,id:ownTerm,revision:'0',enabled:true,
  entry:{...entry,amountRubles:'1500'}}));
 const afterEdit=await pinned(unlinked),edited=await within(unlinked,db=>go(db,afterEdit));assert.ok(edited);
 assert.equal(await within(unlinked,db=>go(db,afterRelink)),null);
 assert.deepEqual(edited.settlements,fresh.settlements,'term edit does not rewrite the recorded link');
 assert.deepEqual(edited.obligations,[{id:ownTerm,revision:'1',role:'display'}]);
 const legacy=await within(unlinked,async db=>{
  const b=await obligationBook(db,uid,unlinked.generation);return reconcileObligations(db,uid,b.entries,due,due);
 });
 assert.equal(legacy.rows[0]?.status,'unmatched');assert.equal(legacy.rows[0]?.staleCount,1,'shape witness is not a verified payment');
 assert.deepEqual(await within(foreign,db=>go(db,other)),unrelated);
 // Physical settlement edges for a future durable reader are genuinely
 // absent now, not a feature flag or a test-injected table.
 const missing=(await pg.owner.query(`SELECT count(*)::int AS edges FROM pg_constraint
   WHERE contype='f' AND confrelid='finance.obligation_settlement'::regclass`)).rows[0]?.edges;
 assert.equal(missing,0);
});

test('confirmed refund is detected as changed graph and never projected as direct linked payment',async()=>{
 await seed(refund,false);
 const uid=refund.ownerId,original=await pinned(refund);
 const previous=await within(refund,db=>go(db,original));assert.ok(previous?.operations[0]);
 const edgeId=id(87),actionId=id(88);
 await within(refund,async db=>{
  const start=await financeView(db,uid);
  const refundTx=await acceptObservation(db,uid,importEpoch(start),id(86),null,{
   accountId:bankAccount,operationDate:{precision:'day',date:actual},postedDate:null,amountMinor:'2500',currency:'RUB',
   merchantText:'Synthetic refund',description:'Synthetic refund',bankCategory:'',bankRefHmac:null,
   versions:{parser:'test',normalizer:'test',sanitizer:'test'}},'refund');
  const current=await financeView(db,uid);
  await previewFinance(db,uid,{actionId,generation:current.generation,revision:current.revision,
   intent:{kind:'link',id:edgeId,link:{sourceId:refundTx.transactionId,targetId:sharedOp,kind:'refund',amountMinor:'2500',status:'confirmed'}}});
  await commitFinance(db,uid,{actionId});
 });
 const current=await pinned(refund);
 assert.notEqual(current.dataRevision,original.dataRevision);
 assert.equal(await within(refund,db=>go(db,original)),null);
 assert.equal(await within(refund,db=>go(db,current)),null,'new revision + actual connected component is outside the direct proof');
 const legacy=await within(refund,async db=>{
  const b=await obligationBook(db,uid,refund.generation);return reconcileObligations(db,uid,b.entries,due,due);
 });
 assert.equal(legacy.rows[0]?.actualMinor,'0');
 assert.equal(legacy.rows[0]?.staleCount,1);
 const results=(await pg.owner.query(`SELECT
  (SELECT count(*)::int FROM finance.obligation_settlement WHERE user_id=$1) AS links,
  (SELECT count(*)::int FROM finance.analyzer_task_request WHERE user_id=$1) AS tasks,
  (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1) AS messages,
  (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1) AS usage`,[uid])).rows[0];
 assert.deepEqual(results,{links:1,tasks:0,messages:0,usage:0});
});
