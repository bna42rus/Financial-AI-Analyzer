import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { dateFact, operationDay, uuid } from '../../../packages/finance-core/src/model.ts';
import { parsePersistedMinor } from '../../../packages/finance-core/src/money.ts';
import { maxStatementCoverageDays } from '../../../packages/finance-core/src/statement-coverage.ts';
import { canonicalFinancial } from '../../../packages/analyzer/src/next/financial-equality.ts';
import type { CalendarBasis, DayRange } from '../../../packages/finance-core/src/statement-coverage.ts';

export const statementCalendarReceiptVersion='cashneuro-statement-calendar-receipt/2' as const;
const domain='cashneuro-statement-declared-calendar/2\0';
const rowsDomain='cashneuro-statement-source-rows/1\0';
const hash=/^[a-f0-9]{64}$(?![\s\S])/u;
const identifier=/^[a-z][a-z0-9_-]{0,80}$(?![\s\S])/u;
const tzdbVersion=/^[0-9]{4}[a-z]$(?![\s\S])/u;
const utcInstant=/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$(?![\s\S])/u;
const hour=3_600_000, day=24*hour, maxRows=1000;

type StatementIdentity=Readonly<DayRange & {
  ownerId:string; generation:string; batchId:string; fileId:string; accountId:string; basis:CalendarBasis;
  declaredRows:number;
  /** Digest of current file/import state and row-to-source/account links
   * inside the existing read fence. Distinct from the source-contents digest. */
  sourceStateDigest:string;
}>;
type WindowAuthority='verified_bank_declaration'|'trusted_declaration_reader';
type CalendarDeclaration=Readonly<StatementIdentity & {
  version:typeof statementCalendarReceiptVersion;
  authority:WindowAuthority;
  profileId:string; profileHash:string; keyId:string;
  /** Pinned named calendar of the entire declared window, not a row offset. */
  sourceZone:string; tzdb:string;
  windowStart:string; windowEndExclusive:string; closedAt:string;
  sourceRowsDigest:string;
}>;
type Profile=Readonly<{hash:string; authority:WindowAuthority; keyId:string; sourceZone:string; tzdb:string}>;
type CalendarGate=Readonly<{
  /** Reconstruct independently from the live authorized import under the
   * existing read fence. Never pass the receipt, HTTP DTO or a caller digest. */
  statement:StatementIdentity;
  liveRows:readonly unknown[];
  queryBasis:CalendarBasis;
  queryZone:string;
  queryAsOf:string;
  /** Server-reviewed formats and key binding only. No real issuer registered. */
  profiles:ReadonlyMap<string,Profile>;
  key:Uint8Array;
}>;
type Checked=Readonly<{status:'matched'; basis:'operation'; sourceZone:string;
  from:string;through:string;profileHash:string;tzdb:string;windowStart:string;windowEndExclusive:string;closedAt:string}>;
type Rejected=Readonly<{status:'unknown';reason:'missing_calendar_receipt'|'invalid_calendar_receipt'|
  'unsupported_calendar_authority'|'statement_changed'|'calendar_basis_mismatch'|'calendar_rules_changed'|
  'unverified_calendar_receipt'|'source_rows_changed'|'calendar_window_mismatch'|'window_not_closed'}>;

const plain=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const matches=(pattern:RegExp,value:unknown)=>typeof value==='string'&&pattern.test(value);
const id=(value:unknown)=>typeof value==='string'&&value.length===36&&uuid(value)===value;
const basis=(value:unknown):value is CalendarBasis=>value==='operation'||value==='posted';
const canonDay=(value:unknown):value is string=>{
  if(typeof value!=='string'||value.length!==10||value.startsWith('0000-'))return false;
  dateFact({precision:'day',date:value});return true;
};
const exactKeys=(value:Record<string,unknown>,keys:readonly string[])=>Reflect.ownKeys(value).length===keys.length&&
  keys.every(key=>Object.hasOwn(value,key)&&'value' in Object.getOwnPropertyDescriptor(value,key)!);
const declKeys=['version','ownerId','generation','batchId','fileId','accountId','basis','from','through','declaredRows','sourceStateDigest',
  'authority','profileId','profileHash','keyId','sourceZone','tzdb','windowStart','windowEndExclusive','closedAt','sourceRowsDigest'] as const;
const rowKeys=['ordinal','accountId','operationDate','postedDate','currency','amountMinor'] as const;
const refuse=(reason:Rejected['reason']):Rejected=>Object.freeze({status:'unknown',reason});
function validIdentity(row:Record<string,unknown>){
  return typeof row.ownerId==='string'&&row.ownerId.trim()===row.ownerId&&row.ownerId.length>0&&row.ownerId.length<=128&&
    id(row.generation)&&id(row.batchId)&&id(row.fileId)&&id(row.accountId)&&basis(row.basis)&&canonDay(row.from)&&canonDay(row.through)&&
    row.from<=row.through&&typeof row.declaredRows==='number'&&Number.isSafeInteger(row.declaredRows)&&
    row.declaredRows>=0&&row.declaredRows<=maxRows&&matches(hash,row.sourceStateDigest);
}
function canonicalZone(zone:unknown) {
  // Intl also accepts explicit offset strings. The first release slice does
  // not equate any fixed offset to a named historical IANA calendar.
  if(typeof zone!=='string'||zone.length>100||!/^(?:UTC|[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)+)$(?![\s\S])/u.test(zone))return null;
  try{return new Intl.DateTimeFormat('en',{timeZone:zone}).resolvedOptions().timeZone;}
  catch{return null;}
}
/** Admit exactly the calendar language the window verifier can consume. Keep
 * the supplied spelling in operator profiles; canonicalization is comparison only. */
export function isStatementCalendarZone(zone:unknown):zone is string{return canonicalZone(zone)!==null;}
function canonicalInstant(value:unknown){
  if(typeof value!=='string'||!utcInstant.test(value))return null;
  const n=Date.parse(value);
  return Number.isFinite(n)&&new Date(n).toISOString()===value?n:null;
}
function wallClock(zone:string){
  const format=new Intl.DateTimeFormat('en-CA',{timeZone:zone,calendar:'gregory',numberingSystem:'latn',era:'short',
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  return (value:number)=>{
    const p=Object.fromEntries(format.formatToParts(new Date(value)).map(x=>[x.type,x.value]));
    return p.era==='AD'&&p.year&&p.year.length<=4?p.year.padStart(4,'0')+'-'+p.month+'-'+p.day+
      'T'+p.hour+':'+p.minute+':'+p.second:null;
  };
}
/** Same round-trip rule as the period binder: reject missing/repeated civil
 * midnight instead of clipping. The certified issuer still owns the
 * interpretation of the signed source window. */
function matchesUniqueMidnight(local:string,claimed:number,wall:ReturnType<typeof wallClock>){
  const target=local+'T00:00:00', utc=Date.parse(target+'Z');
  if(wall(claimed)!==target||claimed%1000!==0||!Number.isFinite(utc))return false;
  const offsets=new Set<number>([utc-claimed]);
  for(let delta=-36;delta<=36;delta+=6){
    const sample=utc+delta*hour, stamp=wall(sample);
    if(!stamp)return false;
    const projected=Date.parse(stamp+'Z');
    if(!Number.isFinite(projected))return false;
    offsets.add(projected-sample);
  }
  return ![...offsets].some(offset=>utc-offset!==claimed&&wall(utc-offset)===target);
}
function normalDate(value:unknown){
  if(!plain(value))throw new TypeError('INVALID_SOURCE_ROW_DATE');
  const precision=Object.getOwnPropertyDescriptor(value,'precision');
  if(!precision||!('value' in precision))throw new TypeError('INVALID_SOURCE_ROW_DATE');
  const keys=precision.value==='day'?['precision','date',...(Object.hasOwn(value,'time')?['time']:[])]:
    ['precision','instant',...(Object.hasOwn(value,'sourceOffsetMinutes')?['sourceOffsetMinutes']:[])];
  if(!exactKeys(value,keys))throw new TypeError('INVALID_SOURCE_ROW_DATE');
  const date=dateFact(value);
  if((date.precision==='day'?date.date:date.instant).startsWith('0000-'))throw new TypeError('INVALID_SOURCE_ROW_DATE');
  return date;
}
function normalizedSourceRows(input:readonly unknown[],accountId:string){
  if(!Array.isArray(input)||input.length>maxRows||!id(accountId))return null;
  const rows=[];
  for(let i=0;i<input.length;i++){
    const raw=Object.getOwnPropertyDescriptor(input,String(i));
    if(!raw||!('value' in raw))return null;
    const row:unknown=raw.value;
    if(!plain(row)||!exactKeys(row,rowKeys)||typeof row.ordinal!=='number'||!Number.isSafeInteger(row.ordinal)||
      row.ordinal<1||row.ordinal>input.length||row.accountId!==accountId||row.currency!=='RUB'||
      typeof row.amountMinor!=='string'||row.amountMinor.length>20||
      parsePersistedMinor(row.amountMinor).toString()!==row.amountMinor)return null;
    rows.push({ordinal:row.ordinal,accountId,operationDate:normalDate(row.operationDate),
      postedDate:row.postedDate===null?null:normalDate(row.postedDate),currency:row.currency,amountMinor:row.amountMinor});
  }
  rows.sort((a,b)=>a.ordinal-b.ordinal);
  return rows.every((r,i)=>r.ordinal===i+1)?rows:null;
}
const digestRows=(rows:NonNullable<ReturnType<typeof normalizedSourceRows>>,accountId:string)=>{
  // Preserve source ordinal and duplicate financial events, but not the SQL
  // delivery order. The empty set still binds the account, not a wildcard.
  return createHash('sha256').update(rowsDomain).update(canonicalFinancial({accountId,rows})).digest('hex');
};
/** Shared normalization for independently verified issuer facts and current
 * imported facts. Returns integrity material, NEVER a proof of issuer identity. */
export function statementSourceRowsDigest(rows:readonly unknown[],accountId:string):string|null{
  try{
    const normalized=normalizedSourceRows(rows,accountId);
    return normalized?digestRows(normalized,accountId):null;
  }catch{return null;}
}

/** Verify an already issuer-authenticated window and the same normalized live
 * rows for ONE owned statement, not an actual issuer signature, complete
 * workspace coverage, or authority to publish. v1 and prepared DTO claims
 * never qualify. This dormant slice intentionally supports only the operation
 * axis and two identical named calendars under the pinned runtime TZDB. */
export function verifyStatementCalendarReceipt(value:unknown,gate:CalendarGate):Checked|Rejected {
  if(value===undefined||value===null)return refuse('missing_calendar_receipt');
  try{
    if(!plain(value)||!exactKeys(value,['declaration','mac'])||!matches(hash,value.mac)||!plain(value.declaration))
      return refuse('invalid_calendar_receipt');
    const d=value.declaration;
    if(!exactKeys(d,declKeys)||d.version!==statementCalendarReceiptVersion||!validIdentity(d)||
       !matches(identifier,d.profileId)||!matches(hash,d.profileHash)||!matches(identifier,d.keyId)||!matches(hash,d.sourceRowsDigest)||
       !matches(tzdbVersion,d.tzdb)||(d.authority!=='verified_bank_declaration'&&d.authority!=='trusted_declaration_reader')||
       !(gate.key instanceof Uint8Array)||gate.key.byteLength!==32)
      return refuse('invalid_calendar_receipt');
    if(!validIdentity(gate.statement)||d.ownerId!==gate.statement.ownerId||d.generation!==gate.statement.generation||
       d.batchId!==gate.statement.batchId||d.fileId!==gate.statement.fileId||d.accountId!==gate.statement.accountId||
       d.basis!==gate.statement.basis||d.from!==gate.statement.from||d.through!==gate.statement.through||
       d.declaredRows!==gate.statement.declaredRows||d.sourceStateDigest!==gate.statement.sourceStateDigest)
      return refuse('statement_changed');
    const profile=gate.profiles.get(d.profileId as string);
    if(!profile||profile.hash!==d.profileHash||profile.authority!==d.authority||profile.keyId!==d.keyId)
      return refuse('unsupported_calendar_authority');
    const liveTzdb=process.versions.tz;
    if(!matches(tzdbVersion,liveTzdb)||d.tzdb!==liveTzdb||d.tzdb!==profile.tzdb)return refuse('calendar_rules_changed');
    const zone=canonicalZone(d.sourceZone);
    if(!zone||zone!==canonicalZone(profile.sourceZone)||zone!==canonicalZone(gate.queryZone)||
       d.basis!=='operation'||gate.queryBasis!=='operation')return refuse('calendar_basis_mismatch');
    const start=canonicalInstant(d.windowStart), end=canonicalInstant(d.windowEndExclusive),
      closedAt=canonicalInstant(d.closedAt), asOf=canonicalInstant(gate.queryAsOf);
    if(start===null||end===null||end<=start||closedAt===null||asOf===null)return refuse('calendar_window_mismatch');
    if(end>closedAt||closedAt>asOf)return refuse('window_not_closed');
    const authorized=createHmac('sha256',gate.key).update(domain).update(canonicalFinancial(d)).digest();
    if(!timingSafeEqual(authorized,Buffer.from(value.mac as string,'hex')))return refuse('unverified_calendar_receipt');
    const declaration=d as CalendarDeclaration, wall=wallClock(zone);
    const civilStart=Date.parse(declaration.from+'T00:00:00Z'),civilEnd=Date.parse(declaration.through+'T00:00:00Z')+day;
    const endDay=new Date(civilEnd).toISOString().slice(0,10),civilDays=(civilEnd-civilStart)/day;
    // The certificate proves endpoint membership, not that every interior
    // civil date existed or qualifies for a downstream daily denominator.
    if(!Number.isInteger(civilDays)||civilDays<1||civilDays>maxStatementCoverageDays||
       !canonDay(endDay)||!matchesUniqueMidnight(declaration.from,start,wall)||!matchesUniqueMidnight(endDay,end,wall))
      return refuse('calendar_window_mismatch');
    let live;
    try{live=normalizedSourceRows(gate.liveRows,declaration.accountId);}catch{return refuse('source_rows_changed');}
    if(!live||live.length!==declaration.declaredRows||digestRows(live,declaration.accountId)!==declaration.sourceRowsDigest)
      return refuse('source_rows_changed');
    for(const row of live){
      const o=row.operationDate, observed=operationDay(o);
      if(observed<declaration.from||observed>declaration.through)return refuse('calendar_window_mismatch');
      if(o.precision==='instant'){
        const t=Date.parse(o.instant);
        if(o.sourceOffsetMinutes===null||o.sourceOffsetMinutes===undefined||t<start||t>=end||wall(t)?.slice(0,10)!==observed)
          return refuse('calendar_window_mismatch');
      }
    }
    return Object.freeze({status:'matched',basis:'operation',sourceZone:zone,from:declaration.from,through:declaration.through,
      profileHash:declaration.profileHash,tzdb:declaration.tzdb,windowStart:declaration.windowStart,
      windowEndExclusive:declaration.windowEndExclusive,closedAt:declaration.closedAt});
  }catch{return refuse('invalid_calendar_receipt');}
}
