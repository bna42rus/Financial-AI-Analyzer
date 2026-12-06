/** File metadata, not transaction date extrema. No source text leaves the device.
 * A local parser claim is not a bank signature or external completeness proof. */
import {dateFact,operationDay} from '../../finance-core/src/model.ts';
import type {PreparedRow} from './contract.ts';
export const statementPeriodVersion='statement-period/1' as const;
export const statementPeriodVersion2='statement-period/2' as const;
export type StatementPeriod={version:typeof statementPeriodVersion|typeof statementPeriodVersion2;from:string;through:string;basis:'operation'|'posted'|'unspecified';declaredRows:number|null};
function iso(value:unknown){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/u.test(value)||value.startsWith('0000-'))throw new TypeError('INVALID_STATEMENT_PERIOD');
 dateFact({precision:'day',date:value});return value;
}
export function parseStatementPeriod(value:unknown):StatementPeriod{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError('INVALID_STATEMENT_PERIOD');
 const r=value as Record<string,unknown>,keys=['version','from','through','basis','declaredRows'];
 if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k))||(r.version!==statementPeriodVersion&&r.version!==statementPeriodVersion2)||r.basis!=='operation'&&r.basis!=='unspecified'&&!(r.version===statementPeriodVersion2&&r.basis==='posted')||r.declaredRows!==null&&(!Number.isSafeInteger(r.declaredRows)||Number(r.declaredRows)<0||Number(r.declaredRows)>1000))throw new TypeError('INVALID_STATEMENT_PERIOD');
 const from=iso(r.from),through=iso(r.through);
 if(from>through)throw new TypeError('INVALID_STATEMENT_PERIOD');
 return {version:r.version as StatementPeriod['version'],from,through,basis:r.basis as StatementPeriod['basis'],declaredRows:r.declaredRows as number|null};
}
function day(s:string){const parts=/^(\d{2})\.(\d{2})\.(\d{4})$/u.exec(s);return iso(parts?parts[3]+'-'+parts[2]+'-'+parts[1]:s);}
const fold=(s:string)=>s.normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/\s+/gu,' ').trim();
/** Only uniquely labelled header fields. Neither a contract date nor dates
 * from the transaction table can supply the declared coverage interval. */
export function declaredStatementPeriod(header:readonly string[]):StatementPeriod|undefined{
 const lines=header.map(fold);
 const period=lines.filter(s=>/^(?:период выписки|период справки|период формирования выписки|период операций)(?:\s|:|$)/u.test(s));
 const counts=lines.filter(s=>/^(?:количество операций|всего операций)(?:\s|:|$)/u.test(s));
 if(period.length!==1||counts.length>1)return;
 const m=/^(?:период выписки|период справки|период формирования выписки|период операций)(?:\s+\(по дате (операции|проводки|обработки)\))?\s*:\s*с (\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2}) по (\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2})(?: включительно)?$/u.exec(period[0]!);
 if(!m)return;
 const count=counts.length?/^(?:количество операций|всего операций)\s*:\s*(\d{1,4})$/u.exec(counts[0]!):null;
 if(counts.length&&!count)return;
 try{
  const basis=m[1]==='операции'?'operation':m[1]?'posted':'unspecified',declaredRows=count?Number(count[1]):null;
  return parseStatementPeriod({version:basis==='posted'||basis==='operation'&&declaredRows===0?statementPeriodVersion2:statementPeriodVersion,from:day(m[2]!),through:day(m[3]!),basis,declaredRows});
 }catch{return;}
}
export function reconcilesStatementRows(period:StatementPeriod,rowsFound:number,rows:readonly PreparedRow[],issues:number,emptyAccount?:PreparedRow['account']){
 if(period.basis==='unspecified'||period.version===statementPeriodVersion&&period.basis!=='operation'||period.declaredRows!==rowsFound||rowsFound<0||rows.length!==rowsFound||issues!==0)return false;
 if(rowsFound===0)return period.version===statementPeriodVersion2&&!!emptyAccount;
 const account=rows[0]!.account;
 return rows.every(r=>{
  const date=period.basis==='posted'?r.postedDate:r.operationDate;
  return r.account.kind===account.kind&&r.account.hmac===account.hmac&&!!date&&
   (date.precision==='day'||typeof date.sourceOffsetMinutes==='number')&&operationDay(date)>=period.from&&operationDay(date)<=period.through;
 });
}
