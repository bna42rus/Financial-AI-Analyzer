/** Independently declared synthetic account/expense-category ledger. The
 * original source corpus is separate; its archived amounts are never seeded. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {TestContext} from 'node:test';
import {acceptAccount,acceptObservation,editFinance,financeView,importEpoch} from '../src/finance.ts';
import {setupIsolatedComparisonHttp,type ComparisonFixtureWindow} from './recognition-category-comparison-http-fixture.ts';
import {withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

export const accountNames=['Учебный счёт Т-Банка','Учебный счёт Сбера','Учебная третья карта'] as const;
export const categoryNames=['Транспорт','Еда вне дома','Учебный резерв','Учебная ёлка','Учебная елка'] as const;
export const foreignAccount='Счёт только другого владельца',foreignCategory='Траты другого владельца';
export const windows={
 oct:{from:'2026-10-01',through:'2026-10-31',day:'2026-10-15'},
 nov:{from:'2026-11-01',through:'2026-11-30',day:'2026-11-15'},
 jan:{from:'2025-01-01',through:'2025-01-31',day:'2025-01-15'},
 partial:{from:'2024-07-01',through:'2024-07-31',day:'2024-07-15'},
 narrower:{from:'2024-08-01',through:'2024-08-31',day:'2024-08-15'},
} as const satisfies Record<string,ComparisonFixtureWindow>;
type Entry=Readonly<{account:0|1|2;category:0|1|2|3|4|null;minor:string}>;

export async function setupExpenseOperandComparisonHttp(t:TestContext,november?:readonly Entry[]){
 const live=await setupIsolatedComparisonHttp(t),{pg,owner,foreign,calendar}=live;
 await withinSyntheticCreditActor(pg,foreign.id,async db=>{
  await acceptAccount(db,foreign.id,importEpoch(await financeView(db,foreign.id)),
   {id:randomUUID(),bankId:'sber',systemName:foreignAccount,type:'bank_account'});
  await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[foreign.id,randomUUID(),foreignCategory]);
 });
 const snapshot=await withinSyntheticCreditActor(pg,owner.id,async db=>{
  const initial=await financeView(db,owner.id),epoch=importEpoch(initial);
  const accounts=accountNames.map((name,i)=>({id:randomUUID(),name,bank:['tbank','sber','ozon'][i]!}));
  for(const a of accounts)await acceptAccount(db,owner.id,epoch,{id:a.id,bankId:a.bank,systemName:a.name,type:'bank_account'});
  const categories=categoryNames.map(name=>({id:initial.categories.find(c=>c.name===name&&!c.parentId)?.id??randomUUID(),name}));
  for(const c of categories.slice(2))await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[owner.id,c.id,c.name]);
  assert.ok(categories.slice(0,2).every(c=>initial.categories.some(d=>d.id===c.id)),'original category names are genuine owned default categories');
  async function declare(w:ComparisonFixtureWindow,entries:readonly Entry[],missing?:0|1|2){
   const date={precision:'day' as const,date:w.day},batch=randomUUID();
   const rows=[];
   for(const e of entries){
    const accountId=accounts[e.account]!.id,categoryId=e.category===null?null:categories[e.category]!.id;
    const {transactionId,observationId}=await acceptObservation(db,owner.id,epoch,randomUUID(),null,
     {accountId,operationDate:date,postedDate:date,amountMinor:e.minor,currency:'RUB',merchantText:'Учебный получатель',
      description:'Синтетическая банковская строка',bankCategory:'Учебная операция',bankRefHmac:null,
      versions:{parser:'synthetic-expense-operand-1',normalizer:'1',sanitizer:'1'}},
     e.category===null?'transfer_in':BigInt(e.minor)>0n?'refund':'purchase');
    const ws=await financeView(db,owner.id);
    await editFinance(db,owner.id,{actionId:randomUUID(),generation:ws.generation,revision:ws.revision,
     intent:{kind:'operation',id:transactionId,patch:{role:e.category===null?'neutral':'expense',categoryId,subcategoryId:null}}});
    rows.push({transactionId,observationId,accountId,categoryId,amountMinor:e.minor,date});
   }
   await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('e',64),'{}','completed')",
    [owner.id,batch,epoch.generation,randomUUID()]);
   const seeds:Parameters<typeof calendar.record>[3][number][]=[],files:Record<string,string>={};
   for(const [i,a] of accounts.entries()){
    const file=randomUUID(),bound=rows.filter(row=>row.accountId===a.id);files[a.id]=file;
    await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
      statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,false,$8,$9,'operation',$7,true,$10)`,
     [owner.id,file,batch,i+1,a.bank,file.replace(/-/gu,'').repeat(2),bound.length,w.from,w.through,bound.length?null:a.id]);
    for(const [j,row] of bound.entries())await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
     VALUES($1,$2,$3,$4,'imported','existing',$5,'bank_account',repeat('d',64),$6)`,
     [owner.id,randomUUID(),file,j+1,row.observationId,BigInt(row.amountMinor)<0n?'debit':'credit']);
    if(i!==missing)seeds.push({fileId:file,accountId:a.id,from:w.from,through:w.through,
     rows:bound.map((row,j)=>({ordinal:j+1,accountId:a.id,operationDate:row.date,postedDate:row.date,currency:'RUB',amountMinor:row.amountMinor}))});
   }
   await calendar.record(db,owner.id,epoch.generation,seeds);
   return {files,seeds,rows,window:w};
  }
  return {generation:epoch.generation,accounts,categories,
   oct:await declare(windows.oct,[
    {account:0,category:0,minor:'-71234'},{account:0,category:0,minor:'1234'},{account:0,category:1,minor:'-30509'},
    {account:1,category:0,minor:'-18691'},{account:1,category:1,minor:'-40123'},{account:1,category:null,minor:'800001'},
    {account:2,category:2,minor:'-99991'},{account:2,category:0,minor:'-137'},
   ]),
   nov:await declare(windows.nov,november??[{account:0,category:1,minor:'-7721'},{account:1,category:0,minor:'-11691'}]),
   jan:await declare(windows.jan,[{account:0,category:0,minor:'-49000'}]),
   partial:await declare(windows.partial,[{account:0,category:0,minor:'-23123'},{account:1,category:1,minor:'-33747'}],1),
   narrower:await declare(windows.narrower,[{account:0,category:0,minor:'-23000'},{account:1,category:1,minor:'-17000'}],2),
  };
 });
 return {...live,snapshot};
}
