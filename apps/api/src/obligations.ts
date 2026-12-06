import type {PoolClient} from 'pg';
import {object,uuid} from '../../../packages/finance-core/src/model.ts';
import {calculateObligationPlan,obligationLabelKey,parseObligationEntry} from '../../../packages/analyzer/src/obligations.ts';
import type {Obligation,ObligationBook} from '../../../packages/analyzer/src/obligations.ts';
import {stableJSON} from './finance-history.ts';
import {HttpError} from './types.ts';
import {prepareFinance} from './finance.ts';

const invalid=():never=>{throw new HttpError(400,'INVALID_INPUT');};
const changed=():never=>{throw new HttpError(409,'FINANCE_CHANGED');};
function revision(raw:unknown):string{if(typeof raw!=='string'||!/^(0|[1-9]\d{0,18})$/u.test(raw))return invalid();return raw;}
async function book(db:PoolClient,userId:string,generation:string):Promise<ObligationBook>{
 const entries=(await db.query<Obligation>('SELECT id,revision,enabled,entry FROM finance.obligation WHERE user_id=$1 ORDER BY label_key,id',[userId])).rows;
 return {generation,entries};
}
function assertGeneration(value:unknown,actual:string){if(uuid(value)!==actual)throw new HttpError(409,'GENERATION_CHANGED');}
export async function obligationRead(db:PoolClient,userId:string,raw:unknown){
 const w=await prepareFinance(db,userId);
 const r=object(raw,['kind','generation','selection','initialRubles','reserveRubles','asOf','through','planCoverage']);
 if(r.kind==='list'){
  object(raw,['kind']);return book(db,userId,w.generation);
 }
 if(r.kind!=='plan')return invalid();
 assertGeneration(r.generation,w.generation);
 if(!Array.isArray(r.selection)||!r.selection.length||r.selection.length>120)return invalid();
 const stored=await book(db,userId,w.generation),seen=new Set<string>();
 const selected=r.selection.map(value=>{
  const item=object(value,['id','revision']),id=uuid(item.id),rev=revision(item.revision);
  if(seen.has(id))return invalid();seen.add(id);
  const row=stored.entries.find(e=>e.id===id);
  if(!row||row.revision!==rev||!row.enabled)return changed();
  return row;
 });
 // An explicit complete declaration must also select every saved active
 // stream. Even then it is only a declaration, not proof of actual liquidity.
 if(r.planCoverage==='declared_complete'&&stored.entries.some(e=>e.enabled&&!seen.has(e.id)))return invalid();
 return {...calculateObligationPlan({initialRubles:r.initialRubles,reserveRubles:r.reserveRubles,asOf:r.asOf,through:r.through,planCoverage:r.planCoverage},selected),generation:w.generation};
}
/** prepareFinance holds the tenant workspace lock and rechecks access.
 * The record version is independent of historical operation revisions. */
export async function obligationChange(db:PoolClient,userId:string,raw:unknown):Promise<ObligationBook>{
 const w=await prepareFinance(db,userId);
 const r=object(raw,['kind','generation','id','revision','entry','enabled']);
 assertGeneration(r.generation,w.generation);
 const id=uuid(r.id),stored=await book(db,userId,w.generation),old=stored.entries.find(e=>e.id===id);
 if(r.kind==='delete'){
  object(raw,['kind','generation','id','revision']);
  const rev=revision(r.revision);if(!old||old.revision!==rev)return changed();
  await db.query('DELETE FROM finance.obligation WHERE user_id=$1 AND id=$2',[userId,id]);return book(db,userId,w.generation);
 }
 if(r.kind!=='save'||typeof r.enabled!=='boolean')return invalid();
 const entry=parseObligationEntry(r.entry),key=obligationLabelKey(entry.label),expected=r.revision===null?null:revision(r.revision);
 // A replay of exactly the same save is safe; don't overwrite a newer row.
 const same=!!old&&stableJSON(old.entry)===stableJSON(entry)&&old.enabled===r.enabled;
 if(expected===null&&old){if(same&&old.revision==='0')return stored;return changed();}
 if(expected!==null&&(!old||old.revision!==expected)){
  if(same&&old&&BigInt(old.revision)===BigInt(expected)+1n)return stored;
  return changed();
 }
 if(!old&&stored.entries.length>=120)throw new HttpError(409,'OBLIGATION_LIMIT');
 if(stored.entries.some(e=>e.id!==id&&obligationLabelKey(e.entry.label)===key))throw new HttpError(409,'OBLIGATION_DUPLICATE');
 if(old){
  if(same)return stored;
  await db.query('UPDATE finance.obligation SET label_key=$3,entry=$4,enabled=$5 WHERE user_id=$1 AND id=$2',[userId,id,key,JSON.stringify(entry),r.enabled]);
 }else await db.query('INSERT INTO finance.obligation(user_id,id,label_key,entry,enabled) VALUES($1,$2,$3,$4,$5)',[userId,id,key,JSON.stringify(entry),r.enabled]);
 return book(db,userId,w.generation);
}
