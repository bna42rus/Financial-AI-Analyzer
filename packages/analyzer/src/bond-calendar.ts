/** Calendar expansion and ACT/365 annualized yield. A conventional bond
 * has one initial outflow followed only by nonnegative dated flows: this
 * guarantees a unique root (if any positive payout exists). No arbitrary
 * root selection for nonconventional schedules. Money stays in minor units. */
export type CouponSchedule={firstDate:string;lastDate:string;interval:number;intervalUnit:'days'|'months';dayRule:'anchor'|'end_of_month';amountRubles:string};
type Payment={date:string;amountRubles:string};
const ms=86400000;
function fail():never{throw new TypeError('CALCULATOR_INPUT_INVALID');}
function day(s:string){const d=Date.parse(s+'T00:00:00Z');if(!Number.isFinite(d)||new Date(d).toISOString().slice(0,10)!==s)fail();return d;}
export function expandCouponSchedule(schedule:CouponSchedule,purchaseDate:string,exitDate:string,money:(v:string)=>string):Payment[]{
 const start=day(schedule.firstDate),last=day(schedule.lastDate),purchase=day(purchaseDate),exit=day(exitDate);
 if(last<start||last-start>36525*ms||!Number.isSafeInteger(schedule.interval)||schedule.interval<1||schedule.interval>366||BigInt(money(schedule.amountRubles))<=0n)fail();
 const anchor=new Date(start),aDay=anchor.getUTCDate(),monthEnd=new Date(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()+1,0)).getUTCDate();
 if(schedule.intervalUnit==='days'&&schedule.dayRule!=='anchor'||schedule.dayRule==='end_of_month'&&aDay!==monthEnd)fail();
 const out:Payment[]=[];
 for(let i=0;i<600;i++){
  let when:number;
  if(schedule.intervalUnit==='days')when=start+i*schedule.interval*ms;
  else {
   const y=anchor.getUTCFullYear(),m=anchor.getUTCMonth()+i*schedule.interval;
   const lastDay=new Date(Date.UTC(y,m+1,0)).getUTCDate();
   when=Date.UTC(y,m,schedule.dayRule==='end_of_month'?lastDay:Math.min(aDay,lastDay));
  }
  if(when>last)fail(); // last date is a real scheduled payment, not a cutoff.
  if(when>purchase&&when<=exit)out.push({date:new Date(when).toISOString().slice(0,10),amountRubles:schedule.amountRubles});
  if(when===last)return out;
 }
 return fail();
}
type DatedFlow={date:string;amountMinor:string};
export type AnnualizedYield={basisPoints:string}|{unavailable:'nonconventional'|'no_payout'|'out_of_range'};
export function annualizedBondYield(flows:readonly DatedFlow[]):AnnualizedYield{
 if(flows.length<2)return {unavailable:'no_payout'};
 const start=day(flows[0]!.date),cost=-BigInt(flows[0]!.amountMinor);
 if(cost<=0n)return {unavailable:'nonconventional'};
 const receipts:{logRatio:number;years:number}[]=[];
 let last=start;
 for(const f of flows.slice(1)){
  const date=day(f.date),amount=BigInt(f.amountMinor);
  if(date<=last||amount<0n)return {unavailable:'nonconventional'};
  last=date;
  if(amount)receipts.push({logRatio:Math.log(Number(amount))-Math.log(Number(cost)),years:(date-start)/(365*ms)});
 }
 if(!receipts.length)return {unavailable:'no_payout'};
 // Solve log(sum(C_i/C_0*exp(-log(1+r)*t_i)))=0 using stable
 // log-sum-exp. Bisection is monotonic, deterministic and bounded.
 const f=(logRate:number)=>{
  const terms=receipts.map(v=>v.logRatio-logRate*v.years),max=Math.max(...terms);
  return max+Math.log(terms.reduce((s,v)=>s+Math.exp(v-max),0));
 };
 let lo=Math.log(0.00005),hi=Math.log(10001);
 if(f(lo)<0||f(hi)>0)return {unavailable:'out_of_range'};
 for(let i=0;i<100;i++){const mid=(lo+hi)/2;if(f(mid)>0)lo=mid;else hi=mid;}
 const bp=Math.round(Math.expm1((lo+hi)/2)*10000);
 if(!Number.isSafeInteger(bp)||bp<=-10000||bp>100000000)return {unavailable:'out_of_range'};
 return {basisPoints:String(bp)};
}
