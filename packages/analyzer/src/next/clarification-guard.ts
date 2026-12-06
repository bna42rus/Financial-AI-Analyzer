/** A reply to a missing-field question may not silently change a confirmed
 * condition. An invalid complete draft has a separate correction path.
 * Compare decimal money/rates by their exact canonical minor representation. */
import {calculatorRublesMinor} from '../calculators.ts';
import type {CalculationParameters} from './intent.ts';
import {scalarClarificationEdits} from './clarification-scalars.ts';
function same(field:string,a:unknown,b:unknown){
 if(typeof a==='string'&&typeof b==='string'&&/(?:Rubles|Percent)$|^percent$/u.test(field)){
  try{return calculatorRublesMinor(a)===calculatorRublesMinor(b);}catch{/* Non-money signed values still require exact equality. */}
 }
 return JSON.stringify(a)===JSON.stringify(b);
}
export function preservesClarification(input:Record<string,unknown>,missing:readonly string[],edits:CalculationParameters['edits'],question?:string,fields:readonly string[]=[...Object.keys(input),...missing]){
 if(!missing.length||missing.some(field=>field==='loan_conditions'||field==='calculation_conditions'))return true;
 const allowed=new Set(missing);
 const explicit=question?scalarClarificationEdits(question,[...new Set(fields)],missing):null;
 // A complete typed answer independently establishes roles. A model cannot
 // move the literal to a different role or silently drop a stated correction.
 if(explicit&&(explicit.length!==edits.length||explicit.some(actual=>!edits.some(edit=>edit.op==='set'&&edit.field===actual.field&&same(edit.field,edit.value,actual.value)))))return false;
 return edits.every(edit=>{
  if(allowed.has(edit.field))return edit.op==='set';
  const existing=input[edit.field];
  // An optional field can be explicitly supplied together with missing
  // inputs; existing values are protected, and clear is not a fill.
  return edit.op==='set'&&(existing===undefined||same(edit.field,existing,edit.value)||!!explicit?.some(actual=>actual.field===edit.field&&same(edit.field,actual.value,edit.value)));
 });
}

/** Composition permits an independently proven correction of the current
 * section only. A bound field is never supplied by a clarification. */
export function preservesCompositionClarification(input:Record<string,unknown>,missing:readonly string[],edits:CalculationParameters['edits'],question:string,fields:readonly string[],bound:readonly string[]){
 if(!edits.length||edits.some(edit=>edit.op!=='set'||bound.includes(edit.field)))return false;
 if(edits.every(edit=>missing.includes(edit.field)))return preservesClarification(input,missing,edits,question,fields);
 const explicit=scalarClarificationEdits(question,fields,missing);
 if(!explicit||explicit.length!==edits.length)return false;
 return edits.every(edit=>edit.op==='set'&&(missing.includes(edit.field)||Object.hasOwn(input,edit.field))&&explicit.some(actual=>actual.field===edit.field&&same(edit.field,actual.value,edit.value)))&&
 edits.some(edit=>edit.op==='set'&&(missing.includes(edit.field)||!same(edit.field,input[edit.field],edit.value)));
}
