/** Shared browser/server guard; it is not a substitute for local statement/HMAC processing. */
const identifiers=/(?:\b(?:\d[\s-]?){13,20}\b)|(?:\b(?:\+?7|8)[\s()-]*(?:\d[\s()-]*){10}\b)|(?:(?:сч[её]т|карт[аы]|договор|телефон|account|card|contract|phone)\s*(?:№|номер|number|:)?\s*[\d+][\d\s()-]{5,})/giu;
const emails=/[\p{L}\p{N}.!#$%&'*+/=?^_`{|}~-]+@[\p{L}\p{N}](?:[\p{L}\p{N}.-]*[\p{L}\p{N}])?\.[\p{L}\p{N}-]{2,}/giu;
const passports=/(?<![\p{L}\p{N}])(?:паспорт|passport)\s*(?:(?:серия|series)\s*)?(?:no\.?|номер|number|:)?\s*\d{2}[ -]?\d{2}\s*(?:(?:no\.?|номер|number|:)?\s*)\d{6}(?!\d)/giu;
const labelledIdentifiers=/(?<![\p{L}\p{N}])(?:сч[её]т|карт[аы]|договор|телефон|account|card|contract|phone|код авторизации|authorization code|номер документа|document id)\s*(?:no\.?|номер|number|:)?\s*(?:[+\d][\d\s()-]{5,}|(?=[\p{L}\p{N}._/-]{6,128}(?![\p{L}\p{N}]))(?=[\p{L}\p{N}._/-]*\d)[\p{L}\p{N}][\p{L}\p{N}._/-]{5,127})/giu;
/** A card *payment amount* is not a card identifier. Exempt only a
 * bounded, explicitly role-labelled ruble amount. Explicit identifier
 * markers, opaque IDs, long digit runs and missing currencies still mask.
 * The check works on the exact matched span, not on surrounding keywords. */
function explicitCardMoney(match:string,offset:number,source:string):boolean{
 if(!/^(?:карты|карта)\s+\d/iu.test(match))return false;
 const prefix=source.slice(0,offset);
 if(!/(?:^|[^\p{L}\p{N}_])(?:ежемесячный\s+)?(?:плат[её]ж|долг|остаток|баланс|лимит|комиссия)\s+$/iu.test(prefix))return false;
 const literal=/^(?:карты|карта) +(\d{1,12}|\d{1,3}(?: \d{3}){1,3})(?:[.,]\d{1,2})? *(?:руб(?:лей|ля|ль|\.)?|₽)(?![\p{L}\p{N}_])/iu.exec(source.slice(offset));
 if(!literal||literal[1]!.replace(/ /gu,'').length>12)return false;
 // Never allow the matched span to include an extra identifier or word.
 return match.length<=literal[0].length&&literal[0].startsWith(match);
}
function maskIdentifier(match:string,offset:number,source:string){
 return explicitCardMoney(match,offset,source)?match:'[реквизиты скрыты]';
}
export function sanitizeText(value:string):string {
 // Join identifiers before matching. Invisible format characters must not
 // split a card/passport/email into fragments that bypass the network guard.
 let text=value.normalize('NFKC').replace(/\p{Cf}/gu,'');
 // All numeric identifiers require a digit, all emails require @. Avoid
 // quadratic email-pattern scans on long non-email bank descriptions.
 if(/\d/u.test(text))text=text.replace(passports,'[реквизиты скрыты]');
 if(text.includes('@'))text=text.replace(emails,'[реквизиты скрыты]');
 if(/\d/u.test(text))text=text.replace(labelledIdentifiers,maskIdentifier).replace(identifiers,maskIdentifier);
 return text.replace(/[\u0000-\u001f\u007f]/g,' ').trim();
}
export function safeText(value:unknown,max=500):string {
 if(typeof value!=='string'||value.length>max||sanitizeText(value)!==value.trim()||/[\u0000-\u001f\u007f]/.test(value))throw new TypeError('UNSANITIZED_TEXT');return value.trim();
}
