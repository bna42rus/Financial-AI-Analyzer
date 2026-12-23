/** Original common isolated proposal seed, shared with the legacy public
 * runner. No new labels, names, source declarations, or fabricated coverage. */
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {financeView} from '../src/finance.ts';
export async function seedIsolatedProposalCommon(db:PoolClient,userId:string,transactions:ReadonlyMap<number,string>){
  for(const label of [8,15])await db.query("UPDATE finance.transaction SET analytics_override='exclude' WHERE user_id=$2 AND id=$1",[transactions.get(label),userId]);
  const parties=new Map<string,string>();
  for(const name of ['Учебный получатель','Учебный арендодатель','Учебная карточка']){
   const id=randomUUID();parties.set(name,id);await db.query("INSERT INTO finance.counterparty(user_id,id,name,state) VALUES($3,$1,$2,'registered')",[id,name,userId]);
  }
  const category=(await financeView(db,userId)).categories.find(c=>c.name==='Продукты'&&c.parentId===null)!;
  for(const [name,merchant,priority] of [['Учебное правило','Магазин A',2],['Второе правило','Магазин A',1],['Правило связи','Связь E',0]] as const)
   await db.query("INSERT INTO finance.rule(user_id,id,name,enabled,priority,conditions,assignments) VALUES($6,$1,$2,true,$3,$4,$5)",[randomUUID(),name,priority,JSON.stringify({merchantEquals:merchant,kind:'purchase'}),JSON.stringify({categoryId:category.id}),userId]);
 return {parties,category};
}
