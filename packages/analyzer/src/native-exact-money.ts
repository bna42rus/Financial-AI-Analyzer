/** A same-invocation exact integer observation, never output authority.
 * Consumer compatibility, source scope, receipt provenance and cross-step
 * release are separate contracts. Receipt values never come from labels,
 * rendering, metric array positions, repeated evaluations, or decimal floats. */
export type ExactMoneyObserver=(owner:string,role:string,minor:bigint)=>void;
export const exactMoneyCandidateVersion='cashneuro-native-exact-money-candidates/1';
type Flow='period_total'|'stock'|'once_amount'|'monthly_rate';
const rows:readonly [string,Flow,readonly string[]][]=[
 ['delivery_savings','period_total',['before','after','saving']],['transit_savings','period_total',['saving']],
 ['savings_alternatives','once_amount',['saving_1','remaining_1','saving_2','remaining_2','saving_3','remaining_3']],
 ['income_allocation','monthly_rate',['cashflow','reserve','goal','remaining','deficit','reserve_shortfall','goal_shortfall']],
 ['cash_schedule','stock',['ending']],['cash_schedule','once_amount',['shortfall']],
 ['tax_by_rules','once_amount',['tax']],['fee_tariff','once_amount',['expected','difference']],
];
export const nativeExactMoneyDescriptors=Object.freeze(rows.flatMap(([owner,flow,roles])=>roles.map(role=>
 Object.freeze({owner,role,output:owner+'.'+role,flow,unit:'RUB' as const,encoding:'minor_integer_string' as const,scope:'user_stated_hypothesis' as const}))));
export type NativeExactMoneyDescriptor=typeof nativeExactMoneyDescriptors[number];
const byKey=new Map(nativeExactMoneyDescriptors.map(d=>[d.output,d]));
export function nativeExactMoneyCapture(owner:string){
 const values=new Map<string,string>();let invalid=false;
 const observe:ExactMoneyObserver=(actual,k,value)=>{
  const key=actual+'.'+k;if(actual!==owner||!byKey.has(key))return;
  if(values.has(key)){invalid=true;return;}values.set(key,value.toString());
 };
 return {observe,finish:(actual:string)=>Object.freeze(!invalid&&actual===owner?Object.fromEntries(values):{})};
}
