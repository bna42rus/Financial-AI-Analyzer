import type {PoolClient} from 'pg';
import {createHash} from 'node:crypto';
import {operationsDataset} from './operations.ts';
import {financialTimezone} from './finance-profile.ts';
import {calendarDay} from '../../../packages/finance-core/src/budgets.ts';
import type {OperationRow} from '../../../packages/finance-core/src/operations.ts';
import {object,uuid,dateFact,operationDay} from '../../../packages/finance-core/src/model.ts';
import {calculateObligationPlan,obligationLabelKey,parseObligationEntry,obligationDates,obligationOccurrences} from '../../../packages/analyzer/src/obligations.ts';
import type {Obligation,ObligationBook,ObligationSettlement} from '../../../packages/analyzer/src/obligations.ts';
import {stableJSON} from './finance-history.ts';
import {HttpError} from './types.ts';
import {prepareFinance} from './finance.ts';

const invalid=():never=>{throw new HttpError(400,'INVALID_INPUT');};
const changed=():never=>{throw new HttpError(409,'FINANCE_CHANGED');};
function revision(raw:unknown):string{if(typeof raw!=='string'||!/^(0|[1-9]\d{0,18})$/u.test(raw))return invalid();return raw;}
export async function obligationBook(db:PoolClient,userId:string,generation:string,boundedRead?:true):Promise<ObligationBook>{
 const entries=(await db.query<Obligation>(`SELECT id,revision,enabled,entry FROM finance.obligation WHERE user_id=$1 ORDER BY label_key,id${boundedRead?' LIMIT 121':''}`,[userId])).rows;
 return {generation,entries};
}
function assertGeneration(value:unknown,actual:string){if(uuid(value)!==actual)throw new HttpError(409,'GENERATION_CHANGED');}
// Read only the term records that can affect a mandatory-payment calendar.
export async function mandatoryObligationBook(db:PoolClient,userId:string,generation:string):Promise<ObligationBook>{
 const entries=(await db.query<Obligation>(`SELECT id,revision,enabled,entry FROM finance.obligation WHERE user_id=$1 AND enabled AND entry->>'kind'='mandatory' ORDER BY label_key,id LIMIT 121`,[userId])).rows;
 return {generation,entries};
}
export async function obligationRead(db:PoolClient,userId:string,raw:unknown){
 const w=await prepareFinance(db,userId);
 const r=object(raw,['kind','generation','selection','initialRubles','reserveRubles','asOf','through','planCoverage','useSettlements','dueDate']);
 if(r.kind==='list'){
  object(raw,['kind']);return obligationBook(db,userId,w.generation);
 }
 if(r.kind!=='plan'&&r.kind!=='reconcile')return invalid();
 assertGeneration(r.generation,w.generation);
 if(!Array.isArray(r.selection)||!r.selection.length||r.selection.length>120)return invalid();
 const stored=await obligationBook(db,userId,w.generation),seen=new Set<string>();
 const selected=r.selection.map(value=>{
  const item=object(value,['id','revision']),id=uuid(item.id),rev=revision(item.revision);
  if(seen.has(id))return invalid();seen.add(id);
  const row=stored.entries.find(e=>e.id===id);
  if(!row||row.revision!==rev||r.kind==='plan'&&!row.enabled)return changed();
  return row;
 });
 if(r.kind==='reconcile'){
  object(raw,['kind','generation','selection','asOf','through','dueDate']);
  return reconcileObligations(db,userId,selected,day(r.asOf),day(r.through),r.dueDate===undefined?undefined:day(r.dueDate));
 }
 object(raw,['kind','generation','selection','initialRubles','reserveRubles','asOf','through','planCoverage','useSettlements']);
 if(r.useSettlements!==undefined&&typeof r.useSettlements!=='boolean')return invalid();
 // An explicit complete declaration must also select every saved active
 // stream. Even then it is only a declaration, not proof of actual liquidity.
 if(r.planCoverage==='declared_complete'&&stored.entries.some(e=>e.enabled&&!seen.has(e.id)))return invalid();
 const settlements=r.useSettlements?await loadSettlements(db,userId,selected,day(r.asOf),day(r.through)):[];
 if(settlements.some(s=>!s.valid)&&r.planCoverage==='declared_complete')throw new HttpError(409,'OBLIGATION_SETTLEMENT_STALE');
 return {...calculateObligationPlan({initialRubles:r.initialRubles,reserveRubles:r.reserveRubles,asOf:r.asOf,through:r.through,planCoverage:r.planCoverage},selected,settlements),generation:w.generation};
}
/** prepareFinance holds the tenant workspace lock and rechecks access.
 * The record version is independent of historical operation revisions. */
export async function obligationChange(db:PoolClient,userId:string,raw:unknown):Promise<ObligationBook>{
 const w=await prepareFinance(db,userId);
 const r=object(raw,['kind','generation','id','revision','entry','enabled','dueDate','operationId','fingerprint']);
 assertGeneration(r.generation,w.generation);
 const id=uuid(r.id),stored=await obligationBook(db,userId,w.generation),old=stored.entries.find(e=>e.id===id);
 if(r.kind==='match'||r.kind==='unlink'){
  object(raw,['kind','generation','id','revision','dueDate','operationId','fingerprint']);
  if(!old||old.revision!==revision(r.revision))return changed();
  await changeSettlement(db,userId,old,r);return obligationBook(db,userId,w.generation);
 }
 if(r.kind==='delete'){
  object(raw,['kind','generation','id','revision']);
  const rev=revision(r.revision);if(!old||old.revision!==rev)return changed();
  await db.query('DELETE FROM finance.obligation WHERE user_id=$1 AND id=$2',[userId,id]);await bump(db,userId);return obligationBook(db,userId,w.generation);
 }
 object(raw,['kind','generation','id','revision','entry','enabled']);
 if(r.kind!=='save'||typeof r.enabled!=='boolean')return invalid();
 const entry=parseObligationEntry(r.entry),key=obligationLabelKey(entry.label),expected=r.revision===null?null:revision(r.revision);
 if(entry.personalDebt){const today=calendarDay((await db.query('SELECT clock_timestamp() AS now')).rows[0].now,await financialTimezone(db,userId)??'Etc/UTC');if(entry.personalDebt.confirmedAsOf>today)return invalid();}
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
 await bump(db,userId);return obligationBook(db,userId,w.generation);
}

const hash=(v:unknown)=>createHash('sha256').update(stableJSON(v)).digest('hex');
function day(value:unknown){const d=dateFact({precision:'day',date:value});if(d.precision!=='day')return invalid();return d.date;}
function distance(a:string,b:string){return Math.abs(Date.parse(a)-Date.parse(b))/86400000;}
async function bump(db:PoolClient,userId:string){await db.query('UPDATE finance.workspace SET revision=revision+1 WHERE user_id=$1',[userId]);}
export type StoredSettlement={id:string;obligation_id:string;due_date:string;actual_date:string;amount_minor:string;entry_hash:string;operation_hash:string};
export const maxUpcomingDueLinks=128;
export async function storedSettlements(db:PoolClient,userId:string,selected:readonly Obligation[],from:string,through:string,
 dueOnly?:true){
 if(through<from||distance(from,through)>=1096)return invalid();
 const time=dueOnly?'due_date BETWEEN $3::date AND $4::date':'(due_date BETWEEN $3::date AND $4::date OR actual_date BETWEEN $3::date AND $4::date)';
 const limit=dueOnly?maxUpcomingDueLinks:4000;
 const rows=(await db.query<StoredSettlement>(`SELECT id,obligation_id,due_date::text,actual_date::text,amount_minor,entry_hash,operation_hash FROM finance.obligation_settlement WHERE user_id=$1 AND obligation_id=ANY($2::uuid[]) AND ${time} ORDER BY due_date,id LIMIT ${limit+1}`,[userId,selected.map(s=>s.id),from,through])).rows;
 if(rows.length>limit)return invalid();return rows;
}

/** Conservative whole-operation eligibility; no inferred settlement. */
function payment(row:OperationRow,obligation:Obligation){
 if(row.date.precision==='instant'&&row.date.sourceOffsetMinutes==null||row.financialContract||row.excludedMinor!=='0'||row.unresolvedMinor!=='0')return null;
 const n=BigInt(row.amountMinor),kind=row.classification.kind.value,role=row.classification.role.value,target=obligation.entry.kind;
 if(['refund','reversal','loan_disbursement','cashback'].includes(kind))return null;
 const debt=kind==='loan_payment'||kind==='credit_card_repayment',saving=kind==='own_transfer'||kind==='transfer_out';
 const date=operationDay(row.date),personal=obligation.entry.personalDebt;
 if(personal){
  // User must still explicitly match the whole bank operation. Never infer
  // payment from merchant/recipient name or an unrelated loan transfer.
  if(row.linked||row.decompositionActive||role==='unresolved'||date<=personal.confirmedAsOf||
   (personal.direction==='payable'?(kind!=='transfer_out'||n>=0n):(kind!=='transfer_in'||n<=0n)))return null;
 }else if(target==='income'?(n<=0n||role!=='income'||row.linked||row.decompositionActive):
  target==='savings'?(n>=0n||!saving||role==='unresolved'||row.decompositionActive):
  n>=0n||!debt&&(role!=='expense'||row.linked||row.decompositionActive))return null;
 const amountMinor=String(n<0n?-n:n);
 const fingerprint=hash({id:row.id,date:row.date,accountId:row.accountId,amountMinor:row.amountMinor,classification:row.classification,parts:row.parts,linked:row.linked,financialContract:row.financialContract,reviewReasons:row.reviewReasons});
 return {id:row.id,date,amountMinor,fingerprint,label:row.classification.merchant.value||'Операция',accountId:row.accountId};
}
export function verifySettlements(rows:readonly StoredSettlement[],selected:readonly Obligation[],operations:readonly OperationRow[]):ObligationSettlement[]{
 const byId=new Map(selected.map(s=>[s.id,s])),byOp=new Map(operations.map(o=>[o.id,o]));
 return rows.map(s=>{
  const row=byId.get(s.obligation_id),op=byOp.get(s.id),actual=row&&op?payment(op,row):null;
  const valid=!!row&&!!actual&&hash(row.entry)===s.entry_hash&&actual.fingerprint===s.operation_hash&&actual.amountMinor===s.amount_minor&&actual.date===s.actual_date&&obligationDates(row.entry,s.due_date,s.due_date).length===1;
  return {id:s.id,obligationId:s.obligation_id,dueDate:s.due_date,actualDate:s.actual_date,amountMinor:s.amount_minor,valid};
 });
}
export async function loadSettlements(db:PoolClient,userId:string,selected:readonly Obligation[],from:string,through:string){
 const rows=await storedSettlements(db,userId,selected,from,through);if(!rows.length)return [];
 return verifySettlements(rows,selected,(await operationsDataset(db,userId)).operations);
}
export async function reconcileObligations(db:PoolClient,userId:string,selected:readonly Obligation[],from:string,through:string,dueDate?:string){
 const stored=await storedSettlements(db,userId,selected,from,through);
 if(dueDate!==undefined&&(selected.length!==1||dueDate<from||dueDate>through||!obligationDates(selected[0]!.entry,dueDate,dueDate).length))return invalid();
 const dataset=stored.length||dueDate?await operationsDataset(db,userId):null;
 const settlements=verifySettlements(stored,selected,dataset?.operations??[]);
 const rows=obligationOccurrences(selected,from,through,settlements),keys=new Set(rows.map(r=>JSON.stringify([r.obligationId,r.dueDate])));
 const orphaned=settlements.filter(s=>!keys.has(JSON.stringify([s.obligationId,s.dueDate])));
 let candidates:NonNullable<ReturnType<typeof payment>>[]=[],limited=false;
 if(dueDate&&dataset){
  const used=new Set((await db.query<{id:string}>('SELECT id FROM finance.obligation_settlement WHERE user_id=$1',[userId])).rows.map(r=>r.id));
  const now=calendarDay((await db.query('SELECT clock_timestamp() AS now')).rows[0].now,await financialTimezone(db,userId)??'Etc/UTC');
  const all=dataset.operations.flatMap(op=>{const p=payment(op,selected[0]!);return p&&!used.has(p.id)&&p.date<=now&&distance(p.date,dueDate)<=31?[p]:[];})
   .sort((a,b)=>distance(a.date,dueDate)-distance(b.date,dueDate)||a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  candidates=all.slice(0,200);limited=all.length>200;
 }
 return {rows,orphaned,candidates,limited,dependencyIds:settlements.filter(s=>s.valid).map(s=>s.id)};
}
async function changeSettlement(db:PoolClient,userId:string,row:Obligation,r:Record<string,unknown>){
 const id=uuid(r.operationId),dueDate=day(r.dueDate);
 const old=(await db.query<StoredSettlement>('SELECT id,obligation_id,due_date::text,actual_date::text,amount_minor,entry_hash,operation_hash FROM finance.obligation_settlement WHERE user_id=$1 AND id=$2',[userId,id])).rows[0];
 if(r.kind==='unlink'){
  if(r.fingerprint!==undefined||!old||old.obligation_id!==row.id||old.due_date!==dueDate)return changed();
  await db.query('DELETE FROM finance.obligation_settlement WHERE user_id=$1 AND id=$2',[userId,id]);await bump(db,userId);return;
 }
 if(!obligationDates(row.entry,dueDate,dueDate).length||typeof r.fingerprint!=='string'||!/^[a-f0-9]{64}$/u.test(r.fingerprint))return invalid();
 const dataset=await operationsDataset(db,userId),op=dataset.operations.find(o=>o.id===id),actual=op?payment(op,row):null;
 const now=calendarDay((await db.query('SELECT clock_timestamp() AS now')).rows[0].now,await financialTimezone(db,userId)??'Etc/UTC');
 if(!actual||actual.date>now||distance(actual.date,dueDate)>31||actual.fingerprint!==r.fingerprint)return changed();
 const entryHash=hash(row.entry);
 if(old){
  if(old.obligation_id===row.id&&old.due_date===dueDate&&old.entry_hash===entryHash&&old.operation_hash===actual.fingerprint)return;
  throw new HttpError(409,'OBLIGATION_ALREADY_MATCHED');
 }
 if(Number((await db.query('SELECT count(*) AS n FROM finance.obligation_settlement WHERE user_id=$1',[userId])).rows[0].n)>=20000)throw new HttpError(409,'OBLIGATION_LIMIT');
 await db.query('INSERT INTO finance.obligation_settlement(user_id,id,obligation_id,due_date,actual_date,amount_minor,entry_hash,operation_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[userId,id,row.id,dueDate,actual.date,actual.amountMinor,entryHash,actual.fingerprint]);await bump(db,userId);
}

/** Bounded, guarded input for the semantic compiler. Not a provider payload.
 * Use the same effective operation verification as the panel. */
export async function obligationRegistrySnapshot(db:PoolClient,userId:string,expectedRevision:string):Promise<import('../../../packages/analyzer/src/obligations.ts').RegistrySnapshot>{
 const w=await prepareFinance(db,userId);
 if(w.revision!==expectedRevision)throw new HttpError(409,'FINANCE_CHANGED');
 const entries=(await obligationBook(db,userId,w.generation)).entries;
 const stored=(await db.query<StoredSettlement>('SELECT id,obligation_id,due_date::text,actual_date::text,amount_minor,entry_hash,operation_hash FROM finance.obligation_settlement WHERE user_id=$1 ORDER BY due_date,id LIMIT 20001',[userId])).rows;
 if(stored.length>20000)return invalid();
 return {revision:expectedRevision,entries,settlements:stored.length?verifySettlements(stored,entries,(await operationsDataset(db,userId)).operations):[]};
}
