/** D62 authored data only: two fully reconciled synthetic statement months,
 * one current tenant/account, real BetterAuth, independent SQL source archive.
 * This module opens no HTTP server and does not sign a real bank statement. */
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import type {TestContext} from 'node:test';
import {analyzerChat} from '../src/analyzer.ts';
import {analyzerTaskContext} from '../src/analyzer-task-store.ts';
import {hasCustomerAnalyzerEntitlement} from '../src/analyzer-access.ts';
import {exactUnifiedStatePermitVersion} from '../src/analyzer-recognition-exact-unified-state.ts';
import {attachSyntheticRecognitionOperatorArchive,readExactRecognitionCalendarWindow,readRecognitionCalendarSnapshots,
 recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {recognitionProtectedCategoryComparisonView} from '../src/analyzer-recognition-read-contract.ts';
import {inspectSyntheticCandidateArtifact} from '../src/analyzer-recognition-synthetic-candidate-policy.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {makeAuth} from '../src/auth.ts';
import {envelope,hashPassword} from '../src/crypto.ts';
import {acceptAccount,acceptObservation,editFinance,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {createExactUnifiedArchiveInertProvider} from './recognition-exact-unified-archive-listener.ts';
import {recordIndependentSyntheticArchive} from './recognition-operator-statement-evidence.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const zone='Europe/Moscow';
const comparison='Сравни расходы по категориям за январь 2024 года и за март 2024 года';
const windows={
 january:{from:'2024-01-01',through:'2024-01-31',days:['2024-01-10','2024-01-12'] as const,
  amountMinor:['-11001','-23999'] as const,opening:'150000',closing:'115000',debit:'35000'},
 march:{from:'2024-03-01',through:'2024-03-31',days:['2024-03-12','2024-03-16'] as const,
  amountMinor:['-31005','-8995'] as const,opening:'115000',closing:'75000',debit:'40000'},
} as const;
const independentExpected=Object.freeze({
 januaryNetMinor:'35000',marchNetMinor:'40000',differenceMinor:'5000',
 rows:Object.freeze([
  Object.freeze({name:'Транспорт',januaryMinor:'11001',marchMinor:'31005',deltaMinor:'20004'}),
  Object.freeze({name:'Еда вне дома',januaryMinor:'23999',marchMinor:'8995',deltaMinor:'-15004'}),
 ]),
});

export async function setupExactUnifiedArchiveTwoMonthFixture(t:TestContext,apiPort=39765,options?:Readonly<{browserAuth?:true;operatorVerificationKey?:Uint8Array}>){
 assert.ok(Number.isInteger(apiPort)&&apiPort>=39760&&apiPort<=39769);
 const artifact=await inspectSyntheticCandidateArtifact();
 const expectedEntrySha256=createHash('sha256')
  .update(await readFile(new URL('./recognition-exact-unified-archive-listener.ts',import.meta.url))).digest('hex');
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),key=options?.operatorVerificationKey?Buffer.from(options.operatorVerificationKey):randomBytes(32);
 assert.equal(key.byteLength,32);
 const retirements:(()=>void)[]=[];
 t.after(async()=>{for(const retire of retirements.reverse())retire();key.fill(0);await pg.close();});
 const endpoint='http://127.0.0.1:'+apiPort;
 const config:Config={profile:'finance',environment:'test',pool:pg.finance,origin:endpoint,baseURL:endpoint,
  authSecret:randomBytes(40).toString('hex'),wrappingKey:randomBytes(32)};
 const ownerId='synthetic-source-archive-'+randomBytes(8).toString('hex');
 const foreignId='synthetic-source-archive-'+randomBytes(8).toString('hex');
 async function seedActor(id:string){
  const email=id+'@example.test',password=randomBytes(24).toString('hex')+'!Aa';
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Offline synthetic archive comparison',$2,true,now(),now())",[id,email]);
  await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)",[id]);
  await pg.owner.query(`INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at)
   VALUES($1,$2,$2,'credential',$3,now(),now())`,[id+'-login',id,await hashPassword(password)]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day',$2,0,0,true,'{"source":"override","limit":25}')`,[id,zone]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id]);
  await pg.owner.query(`INSERT INTO commerce.manual_grant(id,email,term,access_type,quota_policy,reason,creator,state,user_id,activated_at)
   VALUES($1,$2,'{}','Paid','{"source":"override","limit":25}','Synthetic archive comparison only','synthetic-test','active',$3,clock_timestamp())`,
   [id+'-grant',email,id]);
  return withinSyntheticCreditActor(pg,id,async db=>{
   const auth=makeAuth(config,db,envelope(config.wrappingKey));
   const response=await auth.handler(new Request(new URL('/auth/sign-in/email',endpoint),{method:'POST',
    headers:{origin:endpoint,'content-type':'application/json'},body:JSON.stringify({email,password})}));
   assert.equal(response.status,200,'the real library credentials handler must authenticate the synthetic user');
   const cookie=response.headers.getSetCookie().map(s=>s.split(';',1)[0]).join('; ');
   const session=await auth.api.getSession({headers:new Headers({origin:endpoint,cookie}),query:{disableCookieCache:true}});
   assert.ok(cookie&&session?.user.emailVerified&&session.user.id===id&&session.user.email===email,'the issued cookie must reopen the real owner/session');
   return {id,email,password,cookie,sessionId:session.session.id};
  });
 }
 const owner=await seedActor(ownerId),foreign=await seedActor(foreignId);
 const seeded=await withinSyntheticCreditActor(pg,ownerId,async db=>{
  await prepareFinance(db,ownerId);
  await financeProfile(db,ownerId,{timezone:zone,followsDevice:false});
  assert.equal(await hasCustomerAnalyzerEntitlement(db,ownerId,pg.finance.options.database),true);
  const initial=await financeView(db,ownerId),epoch=importEpoch(initial),accountId=randomUUID();
  await acceptAccount(db,ownerId,epoch,{id:accountId,bankId:'tbank',type:'bank_account',systemName:'Учебный счёт архива'});
  const categories=independentExpected.rows.map(x=>initial.categories.find(c=>c.name===x.name&&c.role==='expense'&&!c.parentId)?.id);
  assert.ok(categories.every(x=>typeof x==='string')&&new Set(categories).size===2,'require two distinct current category roots');

  async function declare(w:typeof windows[keyof typeof windows]){
   assert.equal(BigInt(w.opening)-BigInt(w.debit),BigInt(w.closing),'independently authored source reconciles');
   assert.equal(w.amountMinor.reduce((n,x)=>n-BigInt(x),0n),BigInt(w.debit));
   const rows=[];
   for(const [i,amountMinor] of w.amountMinor.entries()){
    const operationDate={precision:'day' as const,date:w.days[i]!},categoryId=categories[i]!;
    const obs=await acceptObservation(db,ownerId,epoch,randomUUID(),null,{accountId,operationDate,postedDate:operationDate,
     amountMinor,currency:'RUB',merchantText:'Учебный получатель архива',description:'Независимо заданная синтетическая строка',
     bankCategory:'Учебная операция',bankRefHmac:null,versions:{parser:'synthetic-unified-archive-comparison',normalizer:'1',sanitizer:'1'}},'purchase');
    const beforeEdit=await financeView(db,ownerId);
    await editFinance(db,ownerId,{actionId:randomUUID(),generation:beforeEdit.generation,revision:beforeEdit.revision,
     intent:{kind:'operation',id:obs.transactionId,patch:{role:'expense',categoryId,subcategoryId:null}}});
    rows.push({transactionId:obs.transactionId,observationId:obs.observationId,source:{ordinal:i+1,accountId,operationDate,
     postedDate:operationDate,currency:'RUB',amountMinor}});
   }
   const batchId=randomUUID(),fileId=randomUUID();
   await db.query(`INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status)
    VALUES($1,$2,$3,$4,repeat('e',64),'{}','completed')`,[ownerId,batchId,epoch.generation,randomUUID()]);
   await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
    statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,
    statement_totals_status,statement_opening_minor,statement_closing_minor,statement_credit_minor,statement_debit_minor)
    VALUES($1,$2,$3,1,'tbank',$4,$5,false,$6,$7,'operation',$5,true,'reconciled',$8,$9,0,$10)`,
    [ownerId,fileId,batchId,fileId.replace(/-/gu,'').repeat(2),rows.length,w.from,w.through,w.opening,w.closing,w.debit]);
   for(const row of rows)await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
    VALUES($1,$2,$3,$4,'imported','existing',$5,'bank_account',repeat('d',64),'debit')`,
    [ownerId,randomUUID(),fileId,row.source.ordinal,row.observationId]);
   return {seed:{fileId,accountId,from:w.from,through:w.through,rows:rows.map(r=>r.source)},
    transactionIds:rows.map(r=>r.transactionId),observationIds:rows.map(r=>r.observationId)};
  }
  const january=await declare(windows.january),march=await declare(windows.march);
  const chat=await analyzerChat(db,ownerId,{id:randomUUID(),create:true});
  assert.ok('chatEpoch' in chat&&typeof chat.chatEpoch==='string');
  const global=await analyzerTaskContext(db,ownerId,{generation:epoch.generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}});
  const pin=(await db.query<{generation:string;dataRevision:string;accessRevision:string;erasureRevision:string;name:string;port:number}>(`
   SELECT w.generation,w.revision::text AS "dataRevision",s.epoch::text AS "accessRevision",c.erasure_revision::text AS "erasureRevision",
    current_database() AS name,inet_server_port() AS port FROM finance.workspace w JOIN identity.security_state s USING(user_id)
    JOIN finance.analyzer_chat c USING(user_id) WHERE w.user_id=$1 AND c.id=$2
     AND w.marketplace_catalog_initialized AND w.bank_events_repaired AND w.classifier_dictionary_initialized`,[ownerId,chat.id])).rows[0];
  assert.ok(pin&&pin.generation===epoch.generation);
  return {pin,chatId:chat.id,chatEpoch:chat.chatEpoch!,globalRevision:global.revision,accountId,january,march};
 });
 const {pin,chatId,chatEpoch,globalRevision,accountId,january,march}=seeded;
 const seeds=[january.seed,march.seed] as const,anchorFiles=Object.freeze(seeds.map(x=>x.fileId).sort());
 const calendars={ownerId,generation:pin.generation,timezone:zone,asOf:'2025-01-01T00:00:00.000Z'};
 const snapshots=await withinSyntheticCreditActor(pg,ownerId,db=>readRecognitionCalendarSnapshots(db,calendars,anchorFiles));
 const approval={sourceBank:'tbank',profileId:'synthetic-http-archive',verifierId:'independent-http-example',
  keyId:'synthetic-http-receipt',hash:'8'.repeat(64),authority:'trusted_declaration_reader' as const,sourceZone:zone,tzdb:process.versions.tz!};
 // This existing offline test writer verifies exact fixture rows/scope against
 // independent normalized expectations; it accepts neither an actual bank
 // source nor a changed range nor an absent database snapshot.
 await recordIndependentSyntheticArchive(pg.owner,{owner:ownerId,generation:pin.generation},seeds,snapshots,approval,key,'7'.repeat(64));
 async function openProvider(){
  const provider=createExactUnifiedArchiveInertProvider(pg.finance,ownerId);
  assert.equal(recognitionCalendarTrust(provider),undefined,'SQL receipts do not mount themselves');
  const authority=await attachSyntheticRecognitionOperatorArchive(provider,key,{ownerId,generation:pin.generation,
   files:seeds.map(s=>({fileId:s.fileId,accountId:s.accountId}))});
  retirements.push(authority.retire);return provider;
 }
 const provider=await openProvider(),requestId=randomUUID();
 const body={id:requestId,chatId,chatEpoch,generation:pin.generation,globalRevision,text:comparison};
 const tasks=Object.freeze([Object.freeze({body:Object.freeze(body),mode:recognitionProtectedCategoryComparisonView})]);
 const scope=Object.freeze({ownerId,sessionId:owner.sessionId,chatId,chatEpoch,generation:pin.generation,requestId,
  checkedOriginal:comparison,dataRevision:pin.dataRevision,accessRevision:pin.accessRevision,erasureRevision:pin.erasureRevision,
  globalRevision,statementDependencyDigest:recognitionDigest(anchorFiles)});
 const newEnrollment=()=>({version:exactUnifiedStatePermitVersion,artifact,database:{name:pin.name,port:pin.port},scope,
  permitId:randomUUID(),validUntilMs:Date.now()+10*60*1000});
 const oracle=Object.freeze({...independentExpected,accountId,januaryFileId:january.seed.fileId,marchFileId:march.seed.fileId,
  januaryTransactionIds:Object.freeze(january.transactionIds),marchTransactionIds:Object.freeze(march.transactionIds),
  observationIds:Object.freeze([...january.observationIds,...march.observationIds])});
 // Only this disposable harness may enroll a new user session. It reads a
 // genuinely issued same-host cookie to attest identity/session, never sets
 // one in Chromium or takes an owner, ID, or authority from browser input.
 const browserAuth=options?.browserAuth===true?Object.freeze({
  owner:Object.freeze({email:owner.email,password:owner.password}),foreign:Object.freeze({email:foreign.email,password:foreign.password}),
  async newEnrollmentFromBrowserCookie(cookie:string){
   if(!cookie||cookie===owner.cookie||cookie.length>4096)return null;
   return withinSyntheticCreditActor(pg,ownerId,async db=>{
    const auth=makeAuth(config,db,envelope(config.wrappingKey));
    const session=await auth.api.getSession({headers:new Headers({origin:endpoint,cookie}),query:{disableCookieCache:true}});
    if(!session?.user.emailVerified||session.user.id!==ownerId||session.user.email!==owner.email||session.session.id===owner.sessionId)return null;
    return {...newEnrollment(),scope:Object.freeze({...scope,sessionId:session.session.id})};
   });
  },
 }):undefined;
 return {pg,config,enrollment:newEnrollment(),tasks,anchorFiles,expectedEntrySha256,ownerCookie:owner.cookie,foreignCookie:foreign.cookie,browserAuth,
  oracle,openProvider,newEnrollment,provider,async revokeMarch(){
   // Delete the synthetic archive attestation, not the bank-file fixture,
   // transactions, chat or other month's independently proved statement.
   const db=await pg.owner.connect();let destroy=false;
   try{
    await db.query('BEGIN');
    await db.query("SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='8s'");
    const dropped=await db.query('DELETE FROM finance.statement_source_attestation WHERE user_id=$1 AND file_id=$2',[ownerId,march.seed.fileId]);
    assert.equal(dropped.rowCount,1);await db.query('COMMIT');
   }catch(error){try{await db.query('ROLLBACK');}catch{destroy=true;}throw error;}
   finally{db.release(destroy);}
  },async assertJanuaryStillCertified(currentProvider=provider){
   const januaryWindow=await withinSyntheticCreditActor(pg,ownerId,async db=>{
    await db.query("SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='8s'");
    return readExactRecognitionCalendarWindow(db,calendars,{from:windows.january.from,through:windows.january.through},recognitionCalendarTrust(currentProvider));
   });
   assert.deepEqual(januaryWindow?.manifest.fileIds,[january.seed.fileId]);
  }};
}
