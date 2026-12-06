/** File metadata, not transaction date extrema. No source text leaves the device.
 * A local parser claim is not a bank signature or external completeness proof. */
import {dateFact,operationDay} from '../../finance-core/src/model.ts';
import type {PreparedRow} from './contract.ts';
export const statementPeriodVersion='statement-period/1' as const;
export type StatementPeriod={version:typeof statementPeriodVersion;from:string;through:string;basis:'operation'|'unspecified';declaredRows:number|null};
function iso(value:unknown){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/u.test(value)||value.startsWith('0000-'))throw new TypeError('INVALID_STATEMENT_PERIOD');
 dateFact({precision:'day',date:value});return value;
}
export function parseStatementPeriod(value:unknown):StatementPeriod{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError('INVALID_STATEMENT_PERIOD');
 const r=value as Record<string,unknown>,keys=['version','from','through','basis','declaredRows'];
 if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k))||r.version!==statementPeriodVersion||r.basis!=='operation'&&r.basis!=='unspecified'||r.declaredRows!==null&&(!Number.isSafeInteger(r.declaredRows)||Number(r.declaredRows)<0||Number(r.declaredRows)>1000))throw new TypeError('INVALID_STATEMENT_PERIOD');
 const from=iso(r.from),through=iso(r.through);
 if(from>through)throw new TypeError('INVALID_STATEMENT_PERIOD');
 return {version:statementPeriodVersion,from,through,basis:r.basis,declaredRows:r.declaredRows as number|null};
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
 const m=/^(?:период выписки|период справки|период формирования выписки|период операций)(?:\s+\(по дате операции\))?\s*:\s*с (\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2}) по (\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2})(?: включительно)?$/u.exec(period[0]!);
 if(!m)return;
 const count=counts.length?/^(?:количество операций|всего операций)\s*:\s*(\d{1,4})$/u.exec(counts[0]!):null;
 if(counts.length&&!count)return;
 try{return parseStatementPeriod({version:statementPeriodVersion,from:day(m[1]!),through:day(m[2]!),basis:period[0]!.includes('(по дате операции)')?'operation':'unspecified',declaredRows:count?Number(count[1]):null});}catch{return;}
}
export function reconcilesStatementRows(period:StatementPeriod,rowsFound:number,rows:readonly PreparedRow[],issues:number){
 if(period.basis!=='operation'||period.declaredRows!==rowsFound||rowsFound<=0||rows.length!==rowsFound||issues!==0)return false;
 const account=rows[0]!.account;
 return rows.every(r=>r.account.kind===account.kind&&r.account.hmac===account.hmac&&
  (r.operationDate.precision==='day'||r.operationDate.sourceOffsetMinutes!==undefined&&r.operationDate.sourceOffsetMinutes!==null)&&
  operationDay(r.operationDate)>=period.from&&operationDay(r.operationDate)<=period.through);
}
