import {syntheticOperations} from './operations-fixture.ts';
/** Independently authored, synthetic SQL source, no model, pre-enrolled request
 * or pilot listener. Only the operator fixture can write attestations. */
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import type {TestContext} from 'node:test';
import {hashPassword} from '../src/crypto.ts';
import {acceptAccount,acceptCounterpartyAlias,acceptCounterpartyObservation,acceptObservation,editFinance,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {readRecognitionCalendarSnapshots} from '../src/analyzer-recognition-ledger-window.ts';
import {openOperatorStatementArchive,openSyntheticStatementArchiveForHttp,retireOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {recordIndependentSyntheticArchive} from './recognition-operator-statement-evidence.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const zone='Europe/Moscow',months=['01','03'] as const;
const cards=[
 {name:'Учебный счёт архива',jan:['11001','23999'],mar:['31005','8995']},
 {name:'Карта для поездок',jan:['2123','1077'],mar:['3152','1148']},
 {name:'Накопительный карман',jan:['707','2093'],mar:['100','5000']},
] as const;
export async function setupAppComparisonBooks(t:TestContext,port:number,scope:'individual_archive'|'semantic_budget'|'two_banks'|'interval_archive'='individual_archive',beforeOuterMigration=false,operationListEdges=false,selectedProposalEdges=false,relationSelectionEdges=false){
 assert.ok(Number.isInteger(port)&&port>=39760&&port<=39769);
 assert.ok(!relationSelectionEdges||scope==='semantic_budget'&&!operationListEdges&&!selectedProposalEdges);
 await isolatedSyntheticCreditPostgres();const pg=await postgresFixture({beforeSemanticOuterClaimMigration:beforeOuterMigration}),key=randomBytes(32),otherKey=randomBytes(32);
 const handles:ReturnType<typeof openSyntheticStatementArchiveForHttp>[]=[];
 t.after(async()=>{for(const h of handles)retireOperatorStatementArchive(h);key.fill(0);otherKey.fill(0);await pg.close();});
 const quota=scope==='semantic_budget'?10000:25;
 const endpoint='http://127.0.0.1:'+port,config:Config={profile:'finance',environment:'test',pool:pg.finance,
  origin:endpoint,baseURL:endpoint,authSecret:randomBytes(40).toString('hex'),wrappingKey:randomBytes(32)};
 async function actor(){
  const id=scope==='semantic_budget'?'synthetic-scoped-concept-'+randomUUID():'synthetic-source-archive-'+randomBytes(8).toString('hex'),email=id+'@example.test',password=randomBytes(32).toString('hex')+'!Aa';
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic stock comparison',$2,true,now(),now())",[id,email]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[id+'-login',id,await hashPassword(password)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day',$2,0,0,true,$3::jsonb)`,[id,zone,JSON.stringify({source:'override',limit:quota})]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',$2,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id,quota]);
  await pg.owner.query(`INSERT INTO commerce.manual_grant(id,email,term,access_type,quota_policy,reason,creator,state,user_id,activated_at)
   VALUES($1,$2,'{}','Paid',$4::jsonb,'Synthetic stock comparison','synthetic-test','active',$3,clock_timestamp())`,[id+'-grant',email,id,JSON.stringify({source:'override',limit:quota})]);
  return {id,email,password};
 }
 const owner=await actor(),other=await actor();
 const {generation,records}=await withinSyntheticCreditActor(pg,owner.id,async db=>{
  await prepareFinance(db,owner.id);await financeProfile(db,owner.id,{timezone:zone,followsDevice:false});
  const initial=await financeView(db,owner.id),epoch=importEpoch(initial);
  const groups=['Транспорт','Еда вне дома'].map(name=>{const c=initial.categories.find(c=>c.name===name&&c.role==='expense'&&!c.parentId);assert.ok(c);return c.id;});
  const records=[];
  const party=randomUUID(),alias=randomUUID();
  if(relationSelectionEdges){
   await db.query(`INSERT INTO finance.counterparty(user_id,id,name,state) VALUES($1,$2,'Учебное банковское соответствие','discovered')`,[owner.id,party]);
   await acceptCounterpartyAlias(db,owner.id,epoch,{id:alias,counterpartyId:party,type:'bank_account',hmac:'b'.repeat(64)});
  }
  for(const [i,spec] of cards.entries()){
   const bank=scope==='two_banks'&&i===1?'sber':'tbank';
   const accountId=randomUUID();await acceptAccount(db,owner.id,epoch,{id:accountId,type:'bank_account',bankId:bank,systemName:spec.name});
   for(const month of months){
    const from='2024-'+month+'-01',through=scope==='interval_archive'&&month==='01'?'2024-02-29':'2024-'+month+'-31';
    const rows=[],txs:string[]=[];const inputs:string[]=[...(month==='01'?spec.jan:spec.mar)];
    // The operation-list-specific fixture puts precisely 50/51 independent transactions in January/March.
    if(operationListEdges&&i===0)for(let k=0;k<(month==='01'?44:45);k++)inputs.push(String(3100+k));
    // Relation proof (physical purchase/refund, bank identity) and the
    // older expense-only selection are different independent fixtures.
    if(relationSelectionEdges&&i===0&&month==='01')inputs[1]='-2000';
    if(selectedProposalEdges&&month==='03'&&i===0)inputs.splice(1);
    const txInputs=inputs.map(value=>selectedProposalEdges&&i!==0?value:String(-BigInt(value)));
    const debit=txInputs.reduce((a,v)=>a+(BigInt(v)<0n?-BigInt(v):0n),0n),credit=txInputs.reduce((a,v)=>a+(BigInt(v)>0n?BigInt(v):0n),0n);
    const batch=randomUUID(),file=randomUUID();
    await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('e',64),'{}','completed')",[owner.id,batch,epoch.generation,randomUUID()]);
    await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
     statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,
     statement_totals_status,statement_opening_minor,statement_closing_minor,statement_credit_minor,statement_debit_minor)
     VALUES($1,$2,$3,1,$9,$4,$10,false,$5,$6,'operation',$10,true,'reconciled',500000,$7,$11,$8)`,
     [owner.id,file,batch,file.replace(/-/gu,'').repeat(2),from,through,String(500000n+credit-debit),String(debit),bank,inputs.length,String(credit)]);
    for(const [j,amountMinor] of txInputs.entries()){
     const day={precision:'day' as const,date:'2024-'+month+'-'+String(10+i*2+(j%15))},income=BigInt(amountMinor)>0n;
     const kind=relationSelectionEdges?(i===0?month==='01'?j===0?'purchase':'refund':'transfer_out':'fee'):income?'other':'purchase';
     let o:{transactionId:string;observationId:string};
     if(kind==='transfer_out'){
      // Only this disposable trusted-import fixture can seed identity metadata.
      // acceptObservation intentionally excludes importer-owned version fields.
      const [transactionId]=await syntheticOperations(db,owner.id,1,accountId,groups[0]!,'Учебный получатель',{
       kind,date:day.date,amountMinor,versions:{parser:'synthetic-stock-comparison',normalizer:'1',sanitizer:'1',counterpartyEvidence:'counterparty-identity/1'}});
      assert.ok(transactionId);
      const observationId=(await db.query('SELECT source_observation_id AS id FROM finance.transaction WHERE user_id=$1 AND id=$2',[owner.id,transactionId])).rows[0].id;
      o={transactionId,observationId};await acceptCounterpartyObservation(db,owner.id,epoch,{observationId,counterpartyId:party,aliasId:alias});
     }else o=await acceptObservation(db,owner.id,epoch,randomUUID(),null,{accountId,operationDate:day,postedDate:day,amountMinor,currency:'RUB',
      merchantText:'Учебный получатель',description:'Независимая синтетическая операция',bankCategory:'Учебный расход',
      bankRefHmac:null,versions:{parser:'synthetic-stock-comparison',normalizer:'1',sanitizer:'1'}},kind);
     const now=await financeView(db,owner.id);
     await editFinance(db,owner.id,{actionId:randomUUID(),generation:now.generation,revision:now.revision,
      intent:{kind:'operation',id:o.transactionId,patch:kind==='transfer_out'?{role:'neutral'}:selectedProposalEdges&&income?{role:'income'}:selectedProposalEdges&&month==='01'&&j===1?{role:'expense'}:{role:'expense',categoryId:groups[j%groups.length]!,subcategoryId:null}}});
     await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
      VALUES($1,$2,$3,$4,'imported','existing',$5,'bank_account',repeat('d',64),$6)`,[owner.id,randomUUID(),file,j+1,o.observationId,BigInt(amountMinor)>0n?'credit':'debit']);
     txs.push(o.transactionId);rows.push({ordinal:j+1,accountId,operationDate:day,postedDate:day,currency:'RUB',amountMinor});
    }
    records.push({index:i,month,bank,seed:{fileId:file,accountId,from,through,rows},txs});
   }
  }
  return {generation:epoch.generation,records};
 });
 const files=records.map(r=>r.seed.fileId),snapshots=await withinSyntheticCreditActor(pg,owner.id,db=>readRecognitionCalendarSnapshots(db,
  {ownerId:owner.id,generation},files));
 assert.equal(snapshots.size,6);const seeds=records.map(r=>r.seed);
 const approval={sourceBank:'tbank',
  profileId:'synthetic-http-archive',verifierId:'independent-http-example',keyId:'synthetic-http-receipt',
  hash:'8'.repeat(64),authority:'trusted_declaration_reader',sourceZone:zone,tzdb:process.versions.tz!} as const;
 const second={...approval,sourceBank:'sber',profileId:'synthetic-independent-b',verifierId:'independent-b-example',keyId:'synthetic-bank-b-receipt',hash:'6'.repeat(64)} as const;
 const basis={owner:owner.id,generation};
 await recordIndependentSyntheticArchive(pg.owner,basis,records.filter(r=>r.bank==='tbank').map(r=>r.seed),snapshots,approval,key,'7'.repeat(64));
 if(scope==='two_banks')await recordIndependentSyntheticArchive(pg.owner,basis,records.filter(r=>r.bank==='sber').map(r=>r.seed),snapshots,second,otherKey,'5'.repeat(64));
 return {pg,config,generation,owner,other,records,
 // Return only synthetic operator material to the isolated process launcher;
 // normal HTTP/authenticated roles cannot see or create either verifier key.
 localStartup(mode:'both'|'only-a'|'wrong-b'){
  assert.equal(scope,'two_banks');const database=pg.finance.options.database;
  if(mode==='only-a')return {manifest:{version:'cashneuro-application-statement-source/1',database,profile:approval},keys:Buffer.from(key)};
  return {manifest:{version:'cashneuro-application-statement-source/2',database,profiles:[second,approval]},
   keys:Buffer.concat([mode==='wrong-b'?randomBytes(32):otherKey,key])};
 },open(){
  assert.notEqual(scope,'two_banks','the multi-source scenario uses the ordinary OS process');
  const h=scope==='semantic_budget'||scope==='interval_archive'?openOperatorStatementArchive(approval,key):openSyntheticStatementArchiveForHttp(key,{ownerId:owner.id,generation,files:seeds.map(s=>({fileId:s.fileId,accountId:s.accountId}))});
  handles.push(h);return h;
 },async withdraw(index:number,month:typeof months[number]){
  const r=records.find(r=>r.index===index&&r.month===month);assert.ok(r);
  const dropped=await pg.owner.query('DELETE FROM finance.statement_source_attestation WHERE user_id=$1 AND file_id=$2',[owner.id,r.seed.fileId]);assert.equal(dropped.rowCount,1);
 }};
}
