import type {JsonValue} from './analyzer-recognition-wire.ts';

/** Explicitly admitted semantic source roles. Registry v11 still independently
 * owns the codec, allowed values, units, cadence, native operation and result.
 * An ABSENT source premise never means zero, an actual account or a quote. */
type Term=readonly [string,string|readonly string[],positive?:true];
type Policy=Readonly<{premise:'annuity'|'two_annuities'|'no_income'|'one_unbounded_fee'|'one_bounded_fee'|'none';terms:readonly Term[];optional?:readonly Term[]}>;
const payment=['loan.monthlyPayment','money_per_month',true] as const;
const apr=['loan.annualRate','percent_per_year'] as const;
const expense=['budget.monthlyExpenses','money_per_month'] as const;
const fee:readonly Term[]=[['scenario.base','RUB'],['scenario.percent','percent'],['scenario.fixedFee','RUB']];
const actualFee=['scenario.actualFee','RUB'] as const;
const sources:ReadonlyMap<string,Policy>=new Map<string,Policy>([
 ['loan_capacity',{premise:'annuity',terms:[payment,apr,['loan.months','month']]}],
 ['loan_term',{premise:'annuity',terms:[payment,apr,['loan.principal','RUB',true]]}],
 ['reserve',{premise:'none',terms:[expense,['budget.reserveMonths','month'],['budget.available','RUB']]}],
 ['cash_runway',{premise:'no_income',terms:[expense,['savings.initialCapital','RUB']]}],
 ['refinance',{premise:'two_annuities',terms:[['loan.remainingBalance','RUB',true],
   ['refinance.currentRate','percent_per_year'],['refinance.newRate','percent_per_year'],
   ['refinance.currentMonths','month'],['refinance.newMonths','month'],['refinance.upfrontFees','RUB']]}],
 ['fee_tariff',{premise:'one_unbounded_fee',terms:[...fee,actualFee]}],
 ['fee_tariff_bounded',{premise:'one_bounded_fee',terms:[...fee,['scenario.minimumFee','RUB'],
    ['scenario.maximumFee',['RUB','open_ceiling']]],optional:[actualFee]}],
]);
for(const p of sources.values()){
 for(const t of [...p.terms,...(p.optional??[])]){if(Array.isArray(t[1]))Object.freeze(t[1]);Object.freeze(t);}
 if(p.optional)Object.freeze(p.optional);
 Object.freeze(p.terms);Object.freeze(p);
}
export const recognitionScalarFinancePolicy=(owner:string)=>sources.get(owner);
export function ownsScalarFinanceTerms(policy:Policy,terms:readonly {key:string;sourceUnit:string|null;normalized:JsonValue}[]){
 const accepted=[...policy.terms,...(policy.optional??[])];
 return new Set(terms.map(t=>t.key)).size===terms.length&&policy.terms.every(([key])=>terms.some(t=>t.key===key))&&
   terms.every(t=>accepted.some(([key,units,positive])=>t.key===key&&t.sourceUnit!==null&&
      (typeof units==='string'?units===t.sourceUnit:units.includes(t.sourceUnit))&&
      (!positive||typeof t.normalized==='string'&&t.normalized!=='0')));
}
