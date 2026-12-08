import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import type {Kind} from '../../../packages/finance-core/src/model.ts';
import {calendarDay} from '../../../packages/finance-core/src/budgets.ts';
import {acceptAccount,acceptObservation,commitFinance,editFinance,financeView,importEpoch,previewFinance} from './finance.ts';

const categories={
 food:['Продукты','Магазины'], taxi:['Транспорт','Такси'], cafe:['Еда вне дома','Рестораны и кафе'],
 phone:['Связь и интернет','Мобильная связь'], salary:['Зарплата'], cashback:['Кэшбэк и бонусы','Кэшбэк'],
};
type Entry=readonly [day:string,bank:'T'|'S',kind:Kind,rubles:number,merchant:string,category?:keyof typeof categories];
// Fixture S-A in standard-baseline-acceptance-20261203.md. Test expectations
// use independent transaction labels, never rows returned by the calculator.
const ledger:readonly Entry[]=[
 ['2026-10-02','T','purchase',-2400,'Магазин A','food'],
 ['2026-10-05','T','purchase',-600,'Такси C','taxi'],
 ['2026-10-08','S','purchase',-1600,'Магазин B','food'],
 ['2026-10-11','S','purchase',-1000,'Кафе D','cafe'],
 ['2026-10-15','T','transfer_in',45000,'Работодатель F','salary'],
 ['2026-10-20','T','transfer_out',-5000,'Между своими счетами'],
 ['2026-10-20','S','transfer_in',5000,'Между своими счетами'],
 ['2026-10-22','T','purchase',-500,'Связь E','phone'],
 ['2026-10-28','S','cashback',300,'Банковский кэшбэк','cashback'],
 ['2026-11-02','T','purchase',-3000,'Магазин A','food'],
 ['2026-11-04','S','purchase',-900,'Такси C','taxi'],
 ['2026-11-06','S','purchase',-2000,'Магазин B','food'],
 ['2026-11-10','T','refund',400,'Магазин A'],
 ['2026-11-15','T','transfer_in',47000,'Работодатель F','salary'],
 ['2026-11-20','S','purchase',-500,'Связь E','phone'],
 ['2026-11-23','T','purchase',-1200,'Кафе D','cafe'],
 ['2026-11-29','S','purchase',-200,'Учебная покупка'],
 ['2026-12-01','T','purchase',-800,'Магазин A','food'],
 ['2026-12-02','S','purchase',-300,'Такси C','taxi'],
 ['2026-12-03','T','transfer_out',-700,'Смысл не определён'],
];

export async function seedAnalyzerStandardLedger(db:PoolClient,user:string,extra?:Entry){
 const first=await financeView(db,user);
 const accounts={T:randomUUID(),S:randomUUID()};
 await acceptAccount(db,user,importEpoch(first),{id:accounts.T,bankId:'tbank',type:'bank_account',systemName:'Учебный счёт Т-Банка'});
 await acceptAccount(db,user,importEpoch(first),{id:accounts.S,bankId:'sber',type:'bank_account',systemName:'Учебный счёт Сбера'});
 const transactions=new Map<number,string>();
 for(const [index,[day,bank,kind,rubles,merchant,category]] of (extra?[...ledger,extra]:ledger).entries()){
  const date={precision:'day',date:day};
  const {transactionId}=await acceptObservation(db,user,importEpoch(first),randomUUID(),null,{
   accountId:accounts[bank],operationDate:date,postedDate:date,amountMinor:String(rubles*100),currency:'RUB',
   merchantText:merchant,description:merchant,bankCategory:'Учебная категория',bankRefHmac:null,
   versions:{parser:'synthetic-standard-1',normalizer:'1',sanitizer:'1'},
  },kind);
  transactions.set(index+1,transactionId);
  if(kind!=='purchase'&&!category)continue;
  const [root,leaf]=category?categories[category]:[];
  const categoryId=root?first.categories.find(item=>item.name===root&&item.parentId===null)?.id:null;
  const subcategoryId=leaf?first.categories.find(item=>item.name===leaf&&item.parentId===categoryId)?.id:null;
  if(root)assert.ok(categoryId,root);
  if(leaf)assert.ok(subcategoryId,leaf);
  const current=await financeView(db,user);
  await editFinance(db,user,{actionId:randomUUID(),generation:current.generation,revision:current.revision,intent:{
   kind:'operation',id:transactionId,patch:{role:kind==='purchase'?'expense':'income',categoryId,subcategoryId},
  }});
 }
 for(const [source,target,kind,amountMinor] of [[6,7,'own_transfer','500000'],[13,1,'refund','40000']] as const){
  const current=await financeView(db,user),actionId=randomUUID();
  await previewFinance(db,user,{actionId,generation:current.generation,revision:current.revision,intent:{kind:'link',link:{
   sourceId:transactions.get(source),targetId:transactions.get(target),kind,amountMinor,status:'confirmed',
  }}});
  await commitFinance(db,user,{actionId});
 }
 return transactions;
}

/** Fixed monthly budgets belonging to the published synthetic S-A ledger. */
export async function seedAnalyzerStandardBudgets(db:PoolClient,user:string){
 const food=(await financeView(db,user)).categories.find(c=>c.name==='Продукты'&&c.parentId===null)?.id;
 assert.ok(food);
 for(const [month,end,limit] of [['10','31','500000'],['11','30','450000']]){
  const from=`2026-${month}-01`,through=`2026-${month}-${end}`;
  const definition={filter:{categoryIds:[food]},basis:'net',period:{kind:'fixed',from,through},timezone:'Europe/Moscow'};
  await db.query('INSERT INTO finance.budget(user_id,id,name,definition,limits) VALUES($1,$2,$3,$4,$5)',
   [user,randomUUID(),`Продукты ${month}.2026`,JSON.stringify(definition),JSON.stringify([{from,limitMinor:limit}])]);
 }
}

/** Three complete calendar months, one account, 200000 income, café
 * 20000/25000/30000 and food 500 each month. No fabricated coverage. */
export const goalHistoryAnchorMonth=(now:Date)=>calendarDay(now,'Europe/Moscow').slice(0,7);
export async function seedAnalyzerGoalHistory(db:PoolClient,user:string,now=new Date(),existingAccount?:string){
 const first=await financeView(db,user),accountId=existingAccount??randomUUID(),[y,m]=goalHistoryAnchorMonth(now).split('-').map(Number);
 if(!existingAccount)await acceptAccount(db,user,importEpoch(first),{id:accountId,bankId:'tbank',type:'bank_account',systemName:'Учебный счёт накоплений'});
 const labels:string[]=[];
 for(let i=0;i<3;i++){
  const day=new Date(Date.UTC(y!,m!-4+i,15)).toISOString().slice(0,10),date={precision:'day' as const,date:day};
  for(const [kind,rubles,merchant,categoryName] of [
   ['transfer_in',200000,'Учебный работодатель','Зарплата'],['purchase',-(20000+i*5000),'Учебное кафе','Еда вне дома'],['purchase',-500,'Учебный повторный платеж','Продукты'],
  ] as const){
   const category=first.categories.find(c=>c.name===categoryName&&c.parentId===null);assert.ok(category);
   const {transactionId}=await acceptObservation(db,user,importEpoch(first),randomUUID(),null,{
    accountId,operationDate:date,postedDate:date,amountMinor:String(rubles*100),currency:'RUB',merchantText:merchant,description:merchant,bankCategory:'Учебная категория',bankRefHmac:null,
    versions:{parser:'synthetic-goal-history-1',normalizer:'1',sanitizer:'1'},
   },kind);
   labels.push(transactionId);const current=await financeView(db,user);
   await editFinance(db,user,{actionId:randomUUID(),generation:current.generation,revision:current.revision,intent:{kind:'operation',id:transactionId,patch:{role:kind==='purchase'?'expense':'income',categoryId:category.id,subcategoryId:null}}});
  }
 }
 return labels;
}

/** Standard S-C: independently specified mixed loan accounting, not part of
 * S-A. Two full 20000 RUB payments, each 15000 principal, 4000 interest,
 * 1000 fee. A uses cashflow, B inherits economic. */
export async function seedAnalyzerCreditLedger(db:PoolClient,user:string){
 const ids=new Map<number,string>();
 const accounts=[randomUUID(),randomUUID()];
 const command=async(intent:unknown)=>{
  const w=await financeView(db,user),actionId=randomUUID();
  await previewFinance(db,user,{actionId,generation:w.generation,revision:w.revision,intent});
  await commitFinance(db,user,{actionId});
 };
 for(const [i,id] of accounts.entries()){
  const w=await financeView(db,user);
  await acceptAccount(db,user,importEpoch(w),{id,bankId:i===0?'tbank':'sber',systemName:'Учебный кредит '+(i+1),type:'loan'});
  const state=await financeView(db,user);
  const p=await acceptObservation(db,user,importEpoch(state),randomUUID(),null,{accountId:id,operationDate:{precision:'day',date:'2026-10-10'},postedDate:null,amountMinor:'-2000000',currency:'RUB',merchantText:'Учебный кредитный платеж',description:'Synthetic S-C',bankCategory:'Учебная категория',bankRefHmac:null,versions:{parser:'synthetic-credit-1',normalizer:'1',sanitizer:'1'}},'loan_payment');
  ids.set(i+1,p.transactionId);
  await command({kind:'components',id:p.transactionId,parts:[{type:'principal',amountMinor:'-1500000'},{type:'interest',amountMinor:'-400000'},{type:'fee',amountMinor:'-100000'}]});
 }
 await command({kind:'analytics',value:'economic'});
 await command({kind:'account',id:accounts[0],patch:{loanMode:'cashflow'}});
 return ids;
}
