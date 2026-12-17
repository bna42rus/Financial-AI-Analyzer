import {monthlyInterest} from './monthly-account-core.ts';
/** Fixed monthly payment under equal-month, nonnegative half-up policy.
 * Some contracts require zero rows to horizon; loan_term stops at payoff.
 * No guess about missing or late payment, no reuse for credit holidays. */
export function fixedPaymentDebt(p:{initial:bigint;rateBps:bigint;payment:bigint;months:number;stopAtPayoff:boolean;includeRows:boolean;onNonAmortizing:()=>never}){
 let balance=p.initial,paid=0n,cost=0n,months=0;
 const rows:{month:number;amountMinor:string;closingMinor:string}[]=[];
 for(let month=1;month<=p.months&&(!p.stopAtPayoff||balance>0n);month++){
  const fee=monthlyInterest(balance,p.rateBps);
  if(balance&&p.payment<=fee)p.onNonAmortizing();
  const due=balance+fee,actual=due<p.payment?due:p.payment;
  balance=due-actual;cost+=fee;paid+=actual;months=month;
  if(p.includeRows)rows.push({month,amountMinor:String(actual),closingMinor:String(balance)});
 }
 return {balance,paid,cost,months,rows};
}
