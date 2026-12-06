/** Explicit, local header totals; this is arithmetic, not bank attestation.
 * Recognized but incomplete/conflicting metadata must not become "absent". */
import {parsePersistedMinor} from '../../finance-core/src/money.ts';
export const statementTotalsVersion='statement-totals/1' as const;
export type StatementTotals={version:typeof statementTotalsVersion;status:'unusable'}|{version:typeof statementTotalsVersion;status:'declared';openingMinor:string;closingMinor:string;creditMinor:string;debitMinor:string};
export type DeclaredStatementTotals=Extract<StatementTotals,{status:'declared'}>;
const invalid=():never=>{throw new TypeError('INVALID_STATEMENT_TOTALS');};
const names={openingMinor:['входящий остаток','начальный остаток','остаток на начало периода'],closingMinor:['исходящий остаток','конечный остаток','остаток на конец периода'],creditMinor:['всего поступлений','оборот по поступлениям','сумма поступлений'],debitMinor:['всего списаний','оборот по списаниям','сумма списаний']} as const;
const fold=(s:string)=>s.normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const unusable=():StatementTotals=>({version:statementTotalsVersion,status:'unusable'});
export function parseStatementTotals(value:unknown):StatementTotals{
 if(!value||typeof value!=='object'||Array.isArray(value))return invalid();
 const r=value as Record<string,unknown>,keys=['version','status',...(r.status==='declared'?Object.keys(names):[])];
 if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k))||r.version!==statementTotalsVersion||!['declared','unusable'].includes(String(r.status)))return invalid();
 if(r.status==='unusable')return unusable();
 for(const k of Object.keys(names)){
  if(typeof r[k]!=='string'||(r[k] as string).length>20)return invalid();
  const amount=parsePersistedMinor(r[k]);
  if((k==='creditMinor'||k==='debitMinor')&&amount<0n)return invalid();
 }
 return {version:statementTotalsVersion,status:'declared',openingMinor:r.openingMinor as string,closingMinor:r.closingMinor as string,creditMinor:r.creditMinor as string,debitMinor:r.debitMinor as string};
}
function amount(s:string,currencyKnown:boolean){
 const m=/^([+-]?)(\d{1,3}(?: \d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(руб\.?|rub|₽)?$/u.exec(s.replaceAll('−','-'));
 if(!m||!m[4]&&!currencyKnown||m[2]!.replaceAll(' ','').length>17)return invalid();
 const n=BigInt(m[2]!.replaceAll(' ',''))*100n+BigInt((m[3]??'').padEnd(2,'0'));
 return parsePersistedMinor((m[1]==='-'?-n:n).toString()).toString();
}
export function declaredStatementTotals(header:readonly string[]):StatementTotals|undefined{
 const lines=header.map(fold),fields=Object.entries(names);
 const candidates=fields.map(([key,aliases])=>({key,lines:lines.filter(line=>aliases.some(a=>line===a||line.startsWith(a+':')||line.startsWith(a+' ')))}));
 if(candidates.every(c=>!c.lines.length))return;
 const currencies=lines.filter(line=>/^(?:валюта счета|валюта выписки)\s*:/u.test(line));
 const currencyKnown=currencies.length===1&&/^(?:валюта счета|валюта выписки)\s*:\s*(?:rub|rur|643|руб\.?|рубль|российский рубль|₽)$/u.test(currencies[0]!);
 if(currencies.length&&!currencyKnown)return unusable();
 if(candidates.some(c=>c.lines.length!==1))return unusable();
 const out:Record<string,unknown>={version:statementTotalsVersion,status:'declared'};
 try{for(const c of candidates){const line=c.lines[0]!,i=line.indexOf(':');if(i<0)return unusable();out[c.key]=amount(line.slice(i+1).trim(),currencyKnown);}return parseStatementTotals(out);}catch{return unusable();}
}
/** Compare both directional turnovers, not merely the signed net. */
export function reconcilesStatementTotals(totals:StatementTotals,rows:readonly {amountMinor:string}[]){
 if(totals.status!=='declared')return false;
 let credits=0n,debits=0n;
 for(const row of rows){const n=parsePersistedMinor(row.amountMinor);if(n>0n)credits+=n;else debits-=n;}
 return credits===BigInt(totals.creditMinor)&&debits===BigInt(totals.debitMinor)&&BigInt(totals.openingMinor)+credits-debits===BigInt(totals.closingMinor);
}
