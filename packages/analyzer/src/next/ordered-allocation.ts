/** Inputs are user-stated minor RUB for the SAME month; order is supplied
 * by an explicit contract or an authored list, never inferred from names. */
export function allocateStatedCash(income:bigint,essential:bigint,targets:readonly bigint[]){
 if(income<0n||essential<0n||targets.length>20||targets.some(t=>t<0n))throw new TypeError('CALCULATOR_INPUT_INVALID');
 const flow=income-essential,available=flow>0n?flow:0n,deficit=flow<0n?-flow:0n;
 let remaining=available;
 const assignments=targets.map(target=>{const amount=target<remaining?target:remaining;remaining-=amount;return amount;});
 if(remaining+assignments.reduce((n,x)=>n+x,0n)!==available||income+deficit!==essential+available)
   throw new TypeError('ALLOCATION_INVARIANT');
 return {flow,available,deficit,remaining,assignments};
}
