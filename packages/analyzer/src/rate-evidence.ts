/** A quoted upper bound or range does not specify a nominal contract rate. */
export function quotedRateRange(text:string){
 const source=text.toLocaleLowerCase('ru-RU').replaceAll('ё','е');
 const number='(?:0|[1-9]\\d{0,2})(?:[.,]\\d{1,2})?';
 const percent=number+'\\s*(?:%|процент(?:а|ов)?)';
 return new RegExp(
  '(?:^|[^\\p{L}])(?:до|от|не менее|не более)\\s+'+percent+'|'+
  percent+'\\s*[–—-]\\s*'+percent+'|'+
  '(?<![\\p{L}\\p{N}.,/-])'+number+'[–—-]'+percent+'|'+
  '(?:ставк\\p{L}*|процент\\p{L}*)\\s+'+number+'\\s*[–—-]\\s*'+percent,'u',
 ).test(source);
}
