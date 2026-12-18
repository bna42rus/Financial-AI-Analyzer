import { createHmac, timingSafeEqual } from 'node:crypto';
import { dateFact, uuid } from '../../../packages/finance-core/src/model.ts';
import { canonicalFinancial } from '../../../packages/analyzer/src/next/financial-equality.ts';
import type { CalendarBasis, DayRange } from '../../../packages/finance-core/src/statement-coverage.ts';

export const statementCalendarReceiptVersion='cashneuro-statement-calendar-receipt/1' as const;
const domain='cashneuro-statement-declared-calendar/1\0';
const hash=/^[a-f0-9]{64}$(?![\s\S])/u;
const identifier=/^[a-z][a-z0-9_-]{0,80}$(?![\s\S])/u;
const tzdbVersion=/^[0-9]{4}[a-z]$(?![\s\S])/u;

type StatementIdentity=Readonly<DayRange & {
  ownerId:string; generation:string; fileId:string; accountId:string; basis:CalendarBasis;
  /** Digest of the exact authorized live import source identity, format +
   * revision, period, lineage and coverage-affecting file state. Never raw text. */
  sourceStateDigest:string;
}>;
type WindowAuthority='verified_bank_declaration'|'trusted_declaration_reader';
type CalendarDeclaration=Readonly<StatementIdentity & {
  version:typeof statementCalendarReceiptVersion;
  authority:WindowAuthority;
  profileId:string; profileHash:string;
  /** The named timezone of the *whole declared coverage window*. Not a
   * row timezone, current UTC offset, issuer default, or finance profile. */
  // The issuer must prove this window follows these pinned rules, not
  // merely stamp the server's currently installed version on a bank label.
  sourceZone:string; tzdb:string;
}>;
type Profile=Readonly<{ hash:string; authority:WindowAuthority }>;
type CalendarGate=Readonly<{
  /** Read from the current authorized rows, inside the existing read fence.
   * Reconciliation, uniqueness and live file eligibility remain caller duties. */
  statement:StatementIdentity;
  queryBasis:CalendarBasis;
  queryZone:string;
  /** Only server-reviewable active issuers whose exact format/calendar
   * contract was independently proved. Not parser IDs from an import DTO. */
  profiles:ReadonlyMap<string,Profile>;
  key:Uint8Array;
}>;
type Checked=Readonly<{status:'matched'; basis:CalendarBasis; sourceZone:string;
  from:string;through:string;profileHash:string;tzdb:string}>;
type Rejected=Readonly<{status:'unknown';reason:'missing_calendar_receipt'|'invalid_calendar_receipt'|
  'unsupported_calendar_authority'|'statement_changed'|'calendar_basis_mismatch'|'calendar_rules_changed'|'unverified_calendar_receipt'}>;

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
const declKeys=['version','ownerId','generation','fileId','accountId','basis','from','through','sourceStateDigest',
  'authority','profileId','profileHash','sourceZone','tzdb'] as const;
const refuse=(reason:Rejected['reason']):Rejected=>Object.freeze({status:'unknown',reason});
function validIdentity(row:Record<string,unknown>){
  return typeof row.ownerId==='string'&&row.ownerId.trim()===row.ownerId&&row.ownerId.length>0&&row.ownerId.length<=128&&
    id(row.generation)&&id(row.fileId)&&id(row.accountId)&&basis(row.basis)&&canonDay(row.from)&&canonDay(row.through)&&
    row.from<=row.through&&matches(hash,row.sourceStateDigest);
}
function canonicalZone(zone:unknown) {
  // Intl also accepts explicit offset strings. The first release slice does
  // not equate any fixed offset to a named historical IANA calendar.
  if(typeof zone!=='string'||zone.length>100||!/^(?:UTC|[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)+)$(?![\s\S])/u.test(zone))return null;
  try{return new Intl.DateTimeFormat('en',{timeZone:zone}).resolvedOptions().timeZone;}
  catch{return null;}
}

/** Verify an issuer-authenticated declaration for one LIVE statement, not
 * the authenticity of a bank file and not the completeness of a data read.
 *
 * Current statement-period/1 and /2 imports never have this receipt. Do not
 * infer it from matching actual rows, a filename/bank/default, missing rows,
 * PDF's "(мск)" row column, tabular offsets, or the user's zone. HMAC binds an
 * already proved server declaration; it cannot make such inputs trustworthy.
 *
 * This dormant first slice supports only two identically named calendars
 * (IANA aliases resolved with the SAME pinned runtime TZDB) and exact
 * operation/posted axis. Mismatching timezone equivalence by interval
 * projection is out of this slice. No boundary clipping is performed here. */
export function verifyStatementCalendarReceipt(value:unknown,gate:CalendarGate):Checked|Rejected {
  if(value===undefined||value===null)return refuse('missing_calendar_receipt');
  try{
    if(!plain(value)||!exactKeys(value,['declaration','mac'])||!matches(hash,value.mac)||!plain(value.declaration))
      return refuse('invalid_calendar_receipt');
    const d=value.declaration;
    if(!exactKeys(d,declKeys)||d.version!==statementCalendarReceiptVersion||!validIdentity(d)||
       !matches(identifier,d.profileId)||!matches(hash,d.profileHash)||!matches(tzdbVersion,d.tzdb)||
       (d.authority!=='verified_bank_declaration'&&d.authority!=='trusted_declaration_reader')||
       !(gate.key instanceof Uint8Array)||gate.key.byteLength!==32)
      return refuse('invalid_calendar_receipt');
    // Compare every private identity part to the actual live state, not the
    // declaration's serializable identity or any HTTP/model input.
    if(!validIdentity(gate.statement)||d.ownerId!==gate.statement.ownerId||d.generation!==gate.statement.generation||
       d.fileId!==gate.statement.fileId||d.accountId!==gate.statement.accountId||d.basis!==gate.statement.basis||
       d.from!==gate.statement.from||d.through!==gate.statement.through||d.sourceStateDigest!==gate.statement.sourceStateDigest)
      return refuse('statement_changed');
    const profile=gate.profiles.get(d.profileId as string);
    if(!profile||profile.hash!==d.profileHash||profile.authority!==d.authority)return refuse('unsupported_calendar_authority');
    const liveTzdb=process.versions.tz;
    if(!matches(tzdbVersion,liveTzdb)||d.tzdb!==liveTzdb)return refuse('calendar_rules_changed');
    const zone=canonicalZone(d.sourceZone);
    if(!zone||zone!==canonicalZone(gate.queryZone)||d.basis!==gate.queryBasis)return refuse('calendar_basis_mismatch');
    const authorized=createHmac('sha256',gate.key).update(domain).update(canonicalFinancial(d)).digest();
    if(!timingSafeEqual(authorized,Buffer.from(value.mac as string,'hex')))return refuse('unverified_calendar_receipt');
    const declaration=d as CalendarDeclaration;
    return Object.freeze({status:'matched',basis:declaration.basis,sourceZone:zone,
      from:declaration.from,through:declaration.through,profileHash:declaration.profileHash,tzdb:declaration.tzdb});
  }catch{return refuse('invalid_calendar_receipt');}
}
