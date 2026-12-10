/** A complete rate-only continuation of a uniquely selected scenario.
 * Explicit percent units are required; do not infer a rate from a bare
 * number or accept an extra action. Replacement of a stated old rate
 * must agree with the saved scenario. */
import {calculatorRublesMinor} from '../calculators.ts';
import {localLoanRate} from '../loan-rate-literal.ts';
import {foldSource} from './source-literals.ts';
const rateLiteral=String.raw`\d+(?:[.,]\d{1,2})?\s*(?:%|процент(?:а|ов)?)(?: годовых)?`;
const prefix=String.raw`(?:(?:а|и|тогда|теперь|если|пересчитай)[, ]+)*(?:(?:то же самое|те же условия|остальные условия те же)[, ]+(?:но |только )?)?(?:(?:со ставкой|ставка|ставку на|под)[, :]+)?`;
const rateOnly=new RegExp('^'+prefix+'('+rateLiteral+')$','u');
const replacement=new RegExp('^'+prefix+'('+rateLiteral+')\\s+(?:вместо|заместо)\\s+('+rateLiteral+')$','u');
const monthlyRate=String.raw`\d+(?:[.,]\d{1,2})?\s*(?:%|процент(?:а|ов)?)\s+(?:в месяц|за месяц|ежемесячно|месячных)`;
const monthlyBasis=new RegExp(monthlyRate+'(?![\\p{L}\\p{N}])','u');
const monthlyOnly=new RegExp('^'+prefix+monthlyRate+'(?:,? (?:а )?не годовых)?$','u');
export const hasMonthlyRateBasis=(question:string)=>monthlyBasis.test(foldSource(question));
export const isMonthlyRateContinuation=(question:string)=>monthlyOnly.test(foldSource(question).replace(/[.!?]+$/u,''));
export type RateContinuation={kind:'set';value:string}|{kind:'conflict'}|{kind:'ambiguous'}|null;
export function contextualRate(question:string,previous:string):RateContinuation{
 const text=foldSource(question).replace(/[.!?]+$/u,'').trim();
 const change=replacement.exec(text);
 if(change){
  const next=localLoanRate(change[1]!),old=localLoanRate(change[2]!);
  if(next===null||old===null)return null;
  try{return calculatorRublesMinor(old)===calculatorRublesMinor(previous)?{kind:'set',value:next}:{kind:'conflict'};}catch{return null;}
 }
 const match=rateOnly.exec(text);
 if(match){const value=localLoanRate(match[1]!);return value===null?null:{kind:'set',value};}
 if(/^(?:(?:а|и|теперь|тогда|если) )?\d+(?:[.,]\d{1,2})?$/u.test(text))return {kind:'ambiguous'};
 return null;
}
