/** Existing exact annual-rate literal, independent of the legacy planner. */
import {calculatorRublesMinor} from './calculators.ts';
export const rateLiteral=/([0-9]+(?:[.,][0-9]{1,2})?)\s*(?:%| процент(?:а|ов)?)(?: годовых)?/u;
export function quotedRateRange(text:string){
 const source=text.toLocaleLowerCase('ru-RU').replaceAll('ё','е');
 const percent='\\d+(?:[.,]\\d{1,2})?\\s*(?:%|процент(?:а|ов)?)';
 return new RegExp('(?:^|[^\\p{L}])(?:до|от|не менее|не более)\\s+'+percent+'|'+
  '\\d+(?:[.,]\\d{1,2})?\\s*%?\\s*[–—-]\\s*'+percent,'u').test(source);
}
export function localLoanRate(phrase:string):string|null{
 const match=new RegExp('^'+rateLiteral.source+'$','u').exec(phrase);
 if(!match||match[1]!.length>40)return null;
 const value=match[1]!.replace(',','.');
 try{return BigInt(calculatorRublesMinor(value))<=100000n?value:null;}catch{return null;}
}
