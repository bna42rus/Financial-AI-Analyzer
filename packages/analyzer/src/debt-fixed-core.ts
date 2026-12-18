import {monthlyInterest} from './monthly-account-core.ts';
import {monthlyBasisPointDenominator,roundNonnegativeRatio} from './calculator-math-core.ts';
import type {LoanRow} from './calculators.ts';

const min=(a:bigint,b:bigint)=>a<b?a:b;
const invalid=():never=>{throw new TypeError('CALCULATOR_INPUT_INVALID');};

export function annuityPayment(balance:bigint,bps:bigint,months:number){
 if(!bps)return roundNonnegativeRatio(balance,BigInt(months))||1n;
 const denominator=monthlyBasisPointDenominator;
 const power=(denominator+bps)**BigInt(months),denPower=denominator**BigInt(months);
 const regular=roundNonnegativeRatio(balance*bps*power,denominator*(power-denPower));
 // The rounded payment must cover interest and at least one minor unit of principal.
 const minimum=monthlyInterest(balance,bps)+1n;
 return regular<minimum?minimum:regular;
}

type DebtTerms={
 principal:bigint;rateBps:bigint;months:number;payment:'annuity'|'differentiated';
 rates:ReadonlyMap<number,bigint>;
 prepayments:ReadonlyMap<number,{amount:bigint;strategy:'reduce_payment'|'reduce_term'}>;
};

/** Existing loan policy in minor units. The selected rate applies before the
 * regular payment and the extra payment is capped by the remaining principal. */
export function amortizingDebt(input:DebtTerms){
 const {principal}=input;
 let balance=principal,bps=input.rateBps,end=input.months;
 let payment=annuityPayment(balance,bps,end),principalPayment=roundNonnegativeRatio(balance,BigInt(end))||1n;
 let interestTotal=0n,total=0n;
 const rows:LoanRow[]=[];
 for(let month=1;month<=end&&balance>0n;month++){
  const changed=input.rates.get(month);
  if(changed!==undefined){bps=changed;payment=annuityPayment(balance,bps,end-month+1);}
  const opening=balance,interest=monthlyInterest(balance,bps);
  const paidPrincipal=month===end?balance:input.payment==='differentiated'?min(balance,principalPayment):min(balance,payment-interest);
  if(paidPrincipal<=0n)invalid();
  balance-=paidPrincipal;
  const ordinary=paidPrincipal+interest,event=input.prepayments.get(month),requested=event?.amount??0n,extra=min(balance,requested);
  balance-=extra;interestTotal+=interest;total+=ordinary+extra;
  rows.push({month,openingMinor:String(opening),annualRateBps:Number(bps),interestMinor:String(interest),principalMinor:String(paidPrincipal),
   paymentMinor:String(ordinary),extraMinor:String(extra),unusedExtraMinor:String(requested-extra),closingMinor:String(balance)});
  if(event&&balance>0n){
   if(event.strategy==='reduce_payment'){
    payment=annuityPayment(balance,bps,end-month);principalPayment=roundNonnegativeRatio(balance,BigInt(end-month))||1n;
   }else{
    const left=input.payment==='annuity'?
     fixedPaymentDebt({initial:balance,rateBps:bps,payment,months:end-month,stopAtPayoff:true,includeRows:false,onNonAmortizing:invalid}).months:
     Number((balance+principalPayment-1n)/principalPayment);
    end=Math.min(end,month+left);
   }
  }
 }
 if(balance!==0n)invalid();
 return {rows,principal,total,interestTotal};
}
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
