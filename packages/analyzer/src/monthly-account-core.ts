import {monthlyBasisPointDenominator, roundNonnegativeRatio} from './calculator-math-core.ts';

/** Common kernel for the proven nonnegative equal-month account rule:
 * rate at beginning, interest rounded half-up per month, additions at end.
 * Not interchangeable with market-price, daily contracts or debt policies.
 * Inputs are already validated normalized amounts; per-owner range guard is
 * passed only for a contract that imposes one. */
export type MonthlyAccountInput={
 initial:bigint; months:number; rateBps:bigint; capitalization:boolean;
 regular?:bigint; additions?:ReadonlyMap<number,bigint>; rates?:ReadonlyMap<number,bigint>;
 includeRows?:boolean; stopAt?:bigint; guard?:(n:bigint)=>bigint;
};
export type MonthRow={month:number;rateBps:bigint;opening:bigint;interest:bigint;addition:bigint;closing:bigint};
export const monthlyInterest=(balance:bigint,bps:bigint)=>roundNonnegativeRatio(balance*bps,monthlyBasisPointDenominator);
const closing=(balance:bigint,earned:bigint,addition:bigint,capitalization:boolean)=>balance+addition+(capitalization?earned:0n);
export function monthlyAccount(p:MonthlyAccountInput){
 let balance=p.initial,contributed=balance,interest=0n,bps=p.rateBps,months=0;
 const rows:MonthRow[]=[];const checked=p.guard??((n:bigint)=>n);
 for(let month=1;month<=p.months&&(p.stopAt===undefined||balance<p.stopAt);month++){
  const opening=balance; bps=p.rates?.get(month)??bps;
  const earned=monthlyInterest(opening,bps),addition=(p.regular??0n)+(p.additions?.get(month)??0n);
  interest=checked(interest+earned);contributed=checked(contributed+addition);
  balance=checked(closing(balance,earned,addition,p.capitalization));months=month;
  if(p.includeRows)rows.push({month,rateBps:bps,opening,interest:earned,addition,closing:balance});
 }
 return {balance,contributed,interest,months,rows,gross:checked(contributed+interest)};
}
/** Exact monotone minimal whole-kopeck regular top-up, no rows in search.
 * Applicable ONLY to nonnegative rate/additions and fixed horizon ≥1.
 * No general monotonicity assumption for other financial calculations. */
export function minimumMonthlyTopUp(p:MonthlyAccountInput,target:bigint){
 if(p.months<1||p.months>600||p.initial<0n||p.rateBps<0n||!p.capitalization||target<0n||p.stopAt!==undefined||p.guard!==undefined||[...(p.additions?.values()??[]),...(p.rates?.values()??[])].some(n=>n<0n))throw Error('CALCULATOR_GOAL_DOMAIN_INVALID');
 // Compile the immutable schedule once, then evaluate only the terminal
 // balance in probes. No intermediate row objects, extra sums or codecs.
 let rate=p.rateBps;const schedule:Array<{rate:bigint;extra:bigint}>=[];
 for(let m=1;m<=p.months;m++){rate=p.rates?.get(m)??rate;schedule.push({rate,extra:p.additions?.get(m)??0n});}
 const ends=(regular:bigint)=>{
  let b=p.initial;
  for(const s of schedule)b=closing(b,monthlyInterest(b,s.rate),regular+s.extra,true);
  return b;
 };
 let lo=0n,hi=target;
 // All-zero rate is an exact algebraic case of the same recurrence.
 if(schedule.every(x=>x.rate===0n)){
  const extra=schedule.reduce((sum,x)=>sum+x.extra,0n),gap=target-p.initial-extra,n=BigInt(p.months);
  lo=gap>0n?(gap+n-1n)/n:0n;
 }else if(ends(0n)<target){
  while(lo<hi){const mid=(lo+hi)/2n;if(ends(mid)>=target)hi=mid;else lo=mid+1n;}
 }
 const plan=monthlyAccount({...p,regular:lo,includeRows:true});
 if(plan.balance<target||lo>0n&&ends(lo-1n)>=target)throw new TypeError('CALCULATOR_GOAL_MINIMALITY');
 return {...plan,regular:lo};
}
