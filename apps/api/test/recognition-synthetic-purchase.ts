import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {acceptObservation,editFinance,financeView,importEpoch} from '../src/finance.ts';
import type {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';

type Month='01'|'03'|'05';
type SyntheticEntry=Readonly<{amountMinor:string;kind:'purchase'|'refund'|'transfer_in';role:'expense'|'income'|'neutral';merchantText?:string;civilDay?:string}>;

export function seedSyntheticPurchaseMonth(db:PoolClient,user:string,authority:ReturnType<typeof syntheticRecognitionCalendar>,month:Month,signed:'one'|'all',minor='-120001',extraMinors:readonly string[]=[]){
 return seedSyntheticMetricStatementMonth(db,user,authority,month,signed,[minor,...extraMinors].map(amountMinor=>({amountMinor,kind:'purchase',role:'expense'})));
}

/** Owned synthetic source fixture. Statement signing is checked against the
 * independently prescribed row and scope; no real user data can enter here. */
export function seedSyntheticMetricStatementMonth(db:PoolClient,user:string,authority:ReturnType<typeof syntheticRecognitionCalendar>,month:Month,signed:'one'|'all',entries:readonly SyntheticEntry[],nonEmptyAccountId?:string){
  return seedSyntheticMetricStatementWindow(db,user,authority,{from:'2024-'+month+'-01',through:'2024-'+month+'-31',day:'2024-'+month+'-15'},signed,entries,nonEmptyAccountId);
}

export async function seedSyntheticMetricStatementWindow(db:PoolClient,user:string,authority:ReturnType<typeof syntheticRecognitionCalendar>,
 {from,through,day}:Readonly<{from:string;through:string;day:string}>,signed:'one'|'all',entries:readonly SyntheticEntry[],nonEmptyAccountId?:string){
  assert.ok(entries.length>0&&entries.length<=51);
  assert.ok(from<=day&&day<=through);
  const workspace=await financeView(db,user),accountId=nonEmptyAccountId??workspace.accounts[0]?.id,batch=randomUUID();
  assert.ok(accountId&&workspace.accounts.some(account=>account.id===accountId),'nonempty synthetic statement must bind an existing owned account');
  const transactions:{id:string;observationId:string;minor:string;date:{precision:'day';date:string}}[]=[];
  for(const {amountMinor,kind,role,merchantText,civilDay=day} of entries){
   assert.ok(from<=civilDay&&civilDay<=through);
   const date={precision:'day' as const,date:civilDay};
   const {transactionId}=await acceptObservation(db,user,importEpoch(workspace),randomUUID(),null,{
    accountId,operationDate:date,postedDate:date,amountMinor,currency:'RUB',merchantText:merchantText??'Приватный синтетический продавец',
    description:'Синтетическое содержимое выписки',bankCategory:'Учебные расходы',bankRefHmac:null,
    versions:{parser:'synthetic-expense-loan-1',normalizer:'1',sanitizer:'1'},
   },kind);
   const now=await financeView(db,user);
   await editFinance(db,user,{actionId:randomUUID(),generation:now.generation,revision:now.revision,
    intent:{kind:'operation',id:transactionId,patch:{role,categoryId:null,subcategoryId:null}}});
   const physical=(await db.query("SELECT source_observation_id FROM finance.transaction WHERE user_id=$1 AND id=$2",
     [user,transactionId])).rows[0];
   assert.ok(physical?.source_observation_id);
   transactions.push({id:transactionId,observationId:physical.source_observation_id,minor:amountMinor,date});
  }
  assert.equal(new Set(transactions.map(t=>t.id)).size,transactions.length);
  await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('e',64),'{}','completed')",
    [user,batch,workspace.generation,randomUUID()]);
  const files:string[]=[];
  let emptyFile:string|undefined;
  const seeds:Parameters<typeof authority.record>[3][number][]=[];
  for(const [index,account] of workspace.accounts.entries()){
    const file=randomUUID(),used=account.id===accountId;
    files.push(file);
    if(!used)emptyFile=file;
    await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
      statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
      VALUES($1,$2,$3,$4,'tbank',$5,$6,false,$7,$8,'operation',$6,true,$9)`,
      [user,file,batch,index+1,file.replace(/-/gu,'').repeat(2),used?transactions.length:0,from,through,used?null:account.id]);
    if(used)for(const [i,t] of transactions.entries()){
      await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
        VALUES($1,$2,$3,$4,'imported','existing',$5,'bank_account',repeat('d',64),$6)`,
        [user,randomUUID(),file,i+1,t.observationId,BigInt(t.minor)<0n?'debit':'credit']);
    }
    if(signed==='all'||used)seeds.push({fileId:file,accountId:account.id,from,through,
      rows:used?transactions.map((t,i)=>({ordinal:i+1,accountId:account.id,operationDate:t.date,postedDate:t.date,currency:'RUB',amountMinor:t.minor})):[]});
  }
  assert.equal(workspace.accounts.length,2);
  assert.ok(emptyFile);
  await authority.record(db,user,workspace.generation,seeds);
  return {files:files.sort(),transactionId:transactions[0]!.id,transactionIds:transactions.map(t=>t.id),batch,emptyFile,seeds,from,through};
}
