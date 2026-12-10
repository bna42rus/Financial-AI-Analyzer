import {expressionPatch} from './financial-expression.ts';
/** A reply to a missing-field question may not silently change a confirmed
 * condition. An invalid complete draft has a separate correction path.
 * Compare decimal money/rates by their exact canonical minor representation. */
import type {CalculationParameters} from './intent.ts';
import {scalarClarificationEdits,resolveScalarClarification,sameScalar as same} from './clarification-scalars.ts';
import {resolveStructuredEdits,matchesContextEdits} from './local-calculators.ts';
export function preservesClarification(input:Record<string,unknown>,missing:readonly string[],edits:CalculationParameters['edits'],question?:string,fields:readonly string[]=[...Object.keys(input),...missing],calculator?:string){
 if(calculator==='financial_expression'&&question){const p=expressionPatch(question,input);if(p.kind!=='unrecognized')return p.kind==='resolved'&&matchesContextEdits(p.edits,edits);}
 const structured=question&&calculator?resolveStructuredEdits(calculator,question,input,fields,missing):null;
 if(structured&&structured.kind!=='unrecognized')return structured.kind==='resolved'&&matchesContextEdits(structured.edits,edits);
 const resolution=question?resolveScalarClarification(question,[...new Set(fields)],missing,input,calculator):null;
 if(resolution?.kind==='conflict')return false;
 const explicit=resolution?.kind==='resolved'?resolution.edits:null;
 const allowed=new Set(missing);
 // A complete typed answer independently establishes roles. A model cannot
 // move the literal to a different role or silently drop a stated correction.
 if(explicit&&(explicit.length!==edits.length||explicit.some(actual=>!edits.some(edit=>edit.op==='set'&&edit.field===actual.field&&same(edit.field,edit.value,actual.value)))))return false;
 // Invalid complete drafts have a separate reviewed correction path.
 // Even there, never override an independently decoded conflict.
 if(!missing.length||missing.some(field=>field==='loan_conditions'||field==='calculation_conditions'))return true;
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
export function preservesCompositionClarification(input:Record<string,unknown>,missing:readonly string[],edits:CalculationParameters['edits'],question:string,fields:readonly string[],bound:readonly string[],calculator?:string){
 if(!edits.length||edits.some(edit=>edit.op!=='set'||bound.includes(edit.field)))return false;
 if(calculator==='financial_expression'){const p=expressionPatch(question,input);if(p.kind!=='unrecognized')return p.kind==='resolved'&&matchesContextEdits(p.edits,edits);}
 const structured=calculator?resolveStructuredEdits(calculator,question,input,fields.filter(f=>!bound.includes(f)),missing):null;
 if(structured&&structured.kind!=='unrecognized')return structured.kind==='resolved'&&matchesContextEdits(structured.edits,edits);
 if(edits.every(edit=>missing.includes(edit.field)))return preservesClarification(input,missing,edits,question,fields,calculator);
 const explicit=scalarClarificationEdits(question,fields,missing,input,calculator);
 if(!explicit||explicit.length!==edits.length)return false;
 return edits.every(edit=>edit.op==='set'&&fields.includes(edit.field)&&explicit.some(actual=>actual.field===edit.field&&same(edit.field,actual.value,edit.value)))&&
 edits.some(edit=>edit.op==='set'&&(missing.includes(edit.field)||!same(edit.field,input[edit.field],edit.value)));
}
