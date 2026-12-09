import {parsePersistedMinor} from '../../finance-core/src/money.ts';
/** Optional original-transaction denomination, not an FX calculation. The
 * supported table profile is intentionally bounded to explicit ISO codes
 * with a known number of minor units. No symbol/merchant-name inference. */
const exponent:Readonly<Record<string,number>>=Object.freeze({RUB:2,USD:2,EUR:2,CNY:2,GBP:2,CHF:2,HKD:2,CAD:2,AUD:2,JPY:0});
export type NativeMoney={operationCurrency:string;operationAmountMinor:string};
export function validatedNativeMoney(currency:unknown,minor:unknown,booked:unknown):NativeMoney|null{
 if(typeof currency!=='string'||!Object.hasOwn(exponent,currency)||typeof minor!=='string'||typeof booked!=='string'||minor.length>20)return null;
 try{const n=parsePersistedMinor(minor),b=parsePersistedMinor(booked);if(!n||!b||(n<0n)!==(b<0n))return null;return {operationCurrency:currency,operationAmountMinor:n.toString()};}catch{return null;}
}
export function explicitTableNativeMoney(currency:string,value:string,booked:unknown):NativeMoney|null{
 const code=currency.normalize('NFKC').trim().toUpperCase(),scale=exponent[code];
 if(!Object.hasOwn(exponent,code)||scale===undefined||typeof booked!=='string')return null;
 const text=value.normalize('NFKC').replaceAll('−','-').trim();
 const m=/^([+-]?)(\d{1,3}(?: \d{3})+|\d+)(?:[.,](\d{1,2}))?$/u.exec(text);
 if(!m)return null;
 try{
  const b=parsePersistedMinor(booked),fraction=m[3]??'',whole=m[2]!.replaceAll(' ','');
  if(whole.length>17||scale===0&&/[1-9]/u.test(fraction)||!b||m[1]==='-'&&b>0n||m[1]==='+'&&b<0n)return null;
  const n=BigInt(whole)*(10n**BigInt(scale))+(scale?BigInt(fraction.padEnd(scale,'0')||'0'):0n);
  return validatedNativeMoney(code,(b<0n?-n:n).toString(),booked);
 }catch{return null;}
}
