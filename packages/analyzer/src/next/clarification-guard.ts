/** A reply to a missing-field question may not silently change a confirmed
 * condition. An invalid complete draft has a separate correction path.
 * Compare decimal money/rates by their exact canonical minor representation. */
import {calculatorRublesMinor} from '../calculators.ts';
import type {CalculationParameters} from './intent.ts';
function same(field:string,a:unknown,b:unknown){
 if(typeof a==='string'&&typeof b==='string'&&/(?:Rubles|Percent)$|^percent$/u.test(field)){
  try{return calculatorRublesMinor(a)===calculatorRublesMinor(b);}catch{/* Non-money signed values still require exact equality. */}
 }
 return JSON.stringify(a)===JSON.stringify(b);
}
export function preservesClarification(input:Record<string,unknown>,missing:readonly string[],edits:CalculationParameters['edits']){
 if(!missing.length||missing.some(field=>field==='loan_conditions'||field==='calculation_conditions'))return true;
 const allowed=new Set(missing);
 return edits.every(edit=>{
  if(allowed.has(edit.field))return edit.op==='set';
  const existing=input[edit.field];
  // An optional field can be explicitly supplied together with missing
  // inputs; existing values are protected, and clear is not a fill.
  return edit.op==='set'&&(existing===undefined||same(edit.field,existing,edit.value));
 });
}
