/** Explicit user-confirmed personal debt balance snapshots. A scheduled
 * expense, account transfer or same name does not establish a debt. */
import {foldSource} from './source-literals.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {parseObligationEntry} from '../obligations.ts';
import type {RegistrySnapshot} from '../obligations.ts';
export type PersonalDebtRequest={kind:'personal_debts';direction:'all'|'payable'|'receivable'};
export function personalDebtRequest(question:string):PersonalDebtRequest|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 if(/^(?:сколько я должен знакомым,? а сколько они мне|сколько я должна знакомым,? а сколько они мне|покажи (?:мои )?личные долги и долги передо мной|покажи только подтвержденные личные долги и долги передо мной|сколько я должен людям и сколько должны мне)$/u.test(q))return {kind:'personal_debts',direction:'all'};
 if(/^(?:сколько я должен знакомым|сколько я должна знакомым|покажи мои долги перед людьми|покажи только мои личные долги)$/u.test(q))return {kind:'personal_debts',direction:'payable'};
 if(/^(?:сколько знакомые должны мне|сколько мне должны знакомые|покажи только долги передо мной|покажи долги людей передо мной)$/u.test(q))return {kind:'personal_debts',direction:'receivable'};
 return null;
}
export function personalDebtBalances(snapshot:RegistrySnapshot,asOf:string,request:PersonalDebtRequest){
 const rows: {id:string;label:string;person:string;direction:'payable'|'receivable';confirmedAsOf:string;dueDate:string;enabled:boolean;confirmedMinor:string;settledMinor:string;remainingMinor:string;overpaidMinor:string;staleCount:number}[]=[];
 const deps=new Set<string>(),seen=new Set<string>();let futureCount=0;
 for(const entry of snapshot.entries){
  const metadata=entry.entry.personalDebt;
  if(!metadata||request.direction!=='all'&&metadata.direction!==request.direction)continue;
  const validated=parseObligationEntry(entry.entry),d=validated.personalDebt!;
  if(d.confirmedAsOf>asOf){futureCount++;continue;}
  const original=BigInt(calculatorRublesMinor(validated.amountRubles));
  let paid=0n,staleCount=0;
  for(const s of snapshot.settlements.filter(s=>s.obligationId===entry.id&&s.actualDate>d.confirmedAsOf&&s.actualDate<=asOf)){
   if(seen.has(s.id))throw new TypeError('PERSONAL_DEBT_SETTLEMENT_DUPLICATE');seen.add(s.id);
   if(!s.valid||s.dueDate!==validated.firstDate){staleCount++;continue;}
   const amount=BigInt(s.amountMinor);if(amount<=0n)throw new TypeError('PERSONAL_DEBT_SETTLEMENT_INVALID');
   deps.add(s.id);paid+=amount;
  }
  rows.push({id:entry.id,label:validated.label,person:d.person,direction:d.direction,confirmedAsOf:d.confirmedAsOf,dueDate:validated.firstDate,enabled:entry.enabled,confirmedMinor:String(original),settledMinor:String(paid),remainingMinor:String(original>paid?original-paid:0n),overpaidMinor:String(paid>original?paid-original:0n),staleCount});
 }
 return {rows,dependencyIds:[...deps],futureCount,payableMinor:rows.filter(r=>r.direction==='payable').reduce((n,r)=>n+BigInt(r.remainingMinor),0n).toString(),receivableMinor:rows.filter(r=>r.direction==='receivable').reduce((n,r)=>n+BigInt(r.remainingMinor),0n).toString()};
}
