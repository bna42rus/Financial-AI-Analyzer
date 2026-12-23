/** Independently authored, synthetic SQL source, no model, pre-enrolled request
 * or pilot listener. Only the operator fixture can write attestations. */
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import type {TestContext} from 'node:test';
import {hashPassword} from '../src/crypto.ts';
import {acceptAccount,acceptObservation,commitFinance,editFinance,financeView,previewFinance,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {readRecognitionCalendarSnapshots} from '../src/analyzer-recognition-ledger-window.ts';
import {openOperatorStatementArchiveRegistry,retireOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {recordIndependentSyntheticArchive,recordThreeGoalBudgetMonths} from './recognition-operator-statement-evidence.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

import type {Kind} from '../../../packages/finance-core/src/model.ts';
const zone='Europe/Moscow';
/** Independently fixed synthetic physical inputs, by two banks/accounts and
 * two separated months. No real bank data, no fixture path activated in HTTP. */
const books=[{bank:'tbank' as const,name:'Учебный А',entries:{'01':[{kind:'fee',day:'2024-01-05',amount:'-100',tag:'unrelatedJan'}],
 '03':[{kind:'purchase',day:'2024-03-01',amount:'-20000',tag:'independent'},{kind:'refund',day:'2024-03-10',amount:'3000',tag:'refund'},
 {kind:'transfer_out',day:'2024-03-20',amount:'-6000',tag:'out'}]}},
 {bank:'sber' as const,name:'Учебный Б',entries:{'01':[{kind:'purchase',day:'2024-01-10',amount:'-10000',tag:'purchase'},
 {kind:'transfer_in',day:'2024-01-10',amount:'6000',tag:'in'}],'03':[{kind:'fee',day:'2024-03-02',amount:'-500',tag:'otherMarch'}]}}] satisfies readonly {bank:'sber'|'tbank';name:string;entries:Record<'01'|'03',readonly {kind:Kind;day:string;amount:string;tag:string}[]>}[];
export async function setupCausalArchive(t:TestContext,port:number,scope:'causal'|'goal_budget'='causal'){
 assert.ok(port>=39760&&port<=39769);await isolatedSyntheticCreditPostgres();const pg=await postgresFixture(),key=randomBytes(32),otherKey=randomBytes(32);
 const handles:ReturnType<typeof openOperatorStatementArchiveRegistry>[]=[];
 t.after(async()=>{for(const h of handles)retireOperatorStatementArchive(h);key.fill(0);otherKey.fill(0);await pg.close();});
 const quota=10000,endpoint='http://127.0.0.1:'+port,config:Config={profile:'finance',environment:'test',pool:pg.finance,origin:endpoint,baseURL:endpoint,authSecret:randomBytes(40).toString('hex'),wrappingKey:randomBytes(32)};
 async function actor(){
  const id='synthetic-scoped-concept-'+randomUUID(),email=id+'@example.test',password=randomBytes(32).toString('hex')+'!Aa';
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
 const {generation,records,tags}=await withinSyntheticCreditActor(pg,owner.id,async db=>{
  await prepareFinance(db,owner.id);await financeProfile(db,owner.id,{timezone:zone,followsDevice:false});
  const initial=await financeView(db,owner.id),epoch=importEpoch(initial),category=initial.categories.find(c=>c.role==='expense'&&!c.parentId)!;
  const records=[],tags:Record<string,string>={};
  // Generate only timestamps from the real session's civil month, never
  // financial expectations. Six rows across the three periods are manually known.
  type Entry={kind:Kind;day:string;amount:string;tag:string};
  type Book={bank:'tbank'|'sber';name:string;windows:{month:string;from:string;through:string;inputs:readonly Entry[]}[]};
  const sourceBooks:Book[]=scope==='causal'?books.map(book=>({bank:book.bank,name:book.name,windows:(['01','03'] as const).map(month=>({month,from:'2024-'+month+'-01',through:'2024-'+month+'-31',inputs:book.entries[month]}))})):
   [{bank:'tbank',name:'Учебный бюджет',windows:(await db.query<{month:string;from:string;through:string}>(`SELECT to_char(d,'YYYY-MM') AS month,to_char(d,'YYYY-MM-DD') AS from,
    to_char(d+interval '1 month'-interval '1 day','YYYY-MM-DD') AS through FROM generate_series(
    date_trunc('month',clock_timestamp() AT TIME ZONE $1)-interval '3 months', date_trunc('month',clock_timestamp() AT TIME ZONE $1)-interval '1 month',interval '1 month') d ORDER BY d`,[zone])).rows.map((dates,i)=>({...dates,
    inputs:[{kind:'other',day:dates.month+'-05',tag:'inc'+i,amount:'10000000'},{kind:'purchase',day:dates.month+'-11',tag:'exp'+i,amount:['-3000000','-3400000','-2900000'][i]!}]}))}];
  for(const book of sourceBooks){
   const accountId=randomUUID();await acceptAccount(db,owner.id,epoch,{id:accountId,type:'bank_account',bankId:book.bank,systemName:book.name});
   for(const {month,from,through,inputs} of book.windows){
    const rows=[],txs:string[]=[];
    const debit=inputs.reduce((s,v)=>BigInt(v.amount)<0n?s-BigInt(v.amount):s,0n),credit=inputs.reduce((s,v)=>BigInt(v.amount)>0n?s+BigInt(v.amount):s,0n);
    const batch=randomUUID(),file=randomUUID();
    await db.query(`INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('e',64),'{}','completed')`,[owner.id,batch,epoch.generation,randomUUID()]);
    await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,statement_from,statement_through,statement_basis,
     statement_declared_rows,statement_rows_reconciled,statement_totals_status,statement_opening_minor,statement_closing_minor,statement_credit_minor,statement_debit_minor)
     VALUES($1,$2,$3,1,$4,$5,$6,false,$7,$8,'operation',$6,true,'reconciled',500000,$9,$10,$11)`,
     [owner.id,file,batch,book.bank,file.replace(/-/gu,'').repeat(2),inputs.length,from,through,String(500000n+credit-debit),String(credit),String(debit)]);
    for(const [j,v] of inputs.entries()){
     const day={precision:'day' as const,date:v.day},o=await acceptObservation(db,owner.id,epoch,randomUUID(),null,{accountId,operationDate:day,postedDate:day,amountMinor:v.amount,currency:'RUB',
      merchantText:'Учебный продавец',description:'Независимая синтетическая операция',bankCategory:'Учебная категория',bankRefHmac:null,versions:{parser:'synthetic-causal-window',normalizer:'1',sanitizer:'1'}},v.kind);
     if(scope==='goal_budget'&&v.kind==='other'){
      const now=await financeView(db,owner.id);await editFinance(db,owner.id,{actionId:randomUUID(),generation:now.generation,revision:now.revision,
       intent:{kind:'operation',id:o.transactionId,patch:{role:'income',categoryId:now.categories.find(c=>c.role==='income'&&!c.parentId)!.id,subcategoryId:null}}});
     }
     if(v.kind==='purchase'||v.kind==='fee'){
      const now=await financeView(db,owner.id);await editFinance(db,owner.id,{actionId:randomUUID(),generation:now.generation,revision:now.revision,
       intent:{kind:'operation',id:o.transactionId,patch:{role:'expense',categoryId:category.id,subcategoryId:null}}});
     }
     await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
      VALUES($1,$2,$3,$4,'imported','existing',$5,'bank_account',repeat('d',64),$6)`,[owner.id,randomUUID(),file,j+1,o.observationId,BigInt(v.amount)>0n?'credit':'debit']);
     tags[v.tag]=o.transactionId;txs.push(o.transactionId);rows.push({ordinal:j+1,accountId,operationDate:day,postedDate:day,currency:'RUB',amountMinor:v.amount});
    }
    records.push({bank:book.bank,month,seed:{fileId:file,accountId,from,through,rows},txs});
   }
  }
  if(scope==='causal')for(const [source,target,amountMinor,kind] of [['refund','purchase','3000','refund'],['out','in','6000','own_transfer']] as const){
   const w=await financeView(db,owner.id),actionId=randomUUID();await previewFinance(db,owner.id,{actionId,generation:w.generation,revision:w.revision,
    intent:{kind:'link',link:{sourceId:tags[source],targetId:tags[target],kind,amountMinor,status:'confirmed'}}});await commitFinance(db,owner.id,{actionId});
  }
  const actual=await financeView(db,owner.id);assert.equal(actual.links.filter(l=>l.active).length,scope==='causal'?2:0);
  return {generation:epoch.generation,records,tags};
 });
 const snaps=await withinSyntheticCreditActor(pg,owner.id,db=>readRecognitionCalendarSnapshots(db,{ownerId:owner.id,generation},records.map(r=>r.seed.fileId)));
 assert.equal(snaps.size,scope==='causal'?4:3);
 const approval={sourceBank:'tbank',profileId:'synthetic-causal-a',verifierId:'independent-causal-a',keyId:'synthetic-causal-a',hash:'8'.repeat(64),
  authority:'trusted_declaration_reader',sourceZone:zone,tzdb:process.versions.tz!} as const;
 const second={...approval,sourceBank:'sber',profileId:'synthetic-causal-b',verifierId:'independent-causal-b',keyId:'synthetic-causal-b',hash:'6'.repeat(64)} as const;
 for(const [profile,k,evidence] of [[approval,key,'7'.repeat(64)],[second,otherKey,'5'.repeat(64)]] as const)if(records.some(r=>r.bank===profile.sourceBank))await (scope==='causal'?recordIndependentSyntheticArchive:recordThreeGoalBudgetMonths)(pg.owner,{owner:owner.id,generation},records.filter(r=>r.bank===profile.sourceBank).map(r=>r.seed),snaps,profile,k,evidence);
 return {pg,config,generation,owner,other,records,tags,open(){const h=openOperatorStatementArchiveRegistry([{profile:second,key:otherKey},{profile:approval,key}]);handles.push(h);return h;},
  async withdraw(bank:'tbank'|'sber',month:string){const r=records.find(r=>r.bank===bank&&r.month===month)!;assert.equal((await pg.owner.query('DELETE FROM finance.statement_source_attestation WHERE user_id=$1 AND file_id=$2',[owner.id,r.seed.fileId])).rowCount,1);}};
}
