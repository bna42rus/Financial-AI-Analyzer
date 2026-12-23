/** Operator-managed read boundary. The finance API can neither enroll a profile,
 * attest a file nor replace evidence. Existing ordinary imports are never signed here. */
import {createHmac} from 'node:crypto';
import type { PoolClient } from 'pg';
import { isStatementCalendarZone, statementCalendarReceiptVersion, verifyStatementCalendarReceipt } from './analyzer-statement-calendar-proof.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
type Gate=Parameters<typeof verifyStatementCalendarReceipt>[1];
type Profile=Gate['profiles'] extends ReadonlyMap<string,infer V>?V:never;
export type OperatorStatementArchive=Readonly<{archiveVersion:'cashneuro-operator-statement-source/1'}>;
type Approval=Profile & Readonly<{profileId:string;verifierId:string;sourceBank:string}>;
type SyntheticScope=Readonly<{ownerId:string;generation:string;files:readonly Readonly<{fileId:string;accountId:string}>[]}>;
type Source=Readonly<{profile:Approval;key:Uint8Array}>;
export const maxOperatorStatementSources=8;
const approvals=new WeakMap<OperatorStatementArchive,{sources:readonly Source[];scope?:SyntheticScope}>();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const label=/^[a-z][a-z0-9_-]{0,80}$(?![\s\S])/u;
/** The operator supplies independent verification material, not proof that any
 * individual file or account was reconciled. The SQL archive and calendar
 * verifier still enforce the complete file/owner/source/profile tuple. */
function validateSource(p:Approval,key:Uint8Array){
 if(!p||!label.test(p.sourceBank)||p.sourceBank==='other'||!label.test(p.profileId)||!label.test(p.verifierId)||!label.test(p.keyId)||
  !/^[a-f0-9]{64}$(?![\s\S])/u.test(p.hash)||!isStatementCalendarZone(p.sourceZone)||
  !/^\d{4}[a-z]$(?![\s\S])/u.test(p.tzdb)||!(p.authority==='verified_bank_declaration'||p.authority==='trusted_declaration_reader')||
  !(key instanceof Uint8Array)||key.byteLength!==32)throw new TypeError('STATEMENT_SOURCE_PROFILE_INVALID');
}
function issue(sources:readonly Source[]):OperatorStatementArchive{
 const handle=Object.freeze({archiveVersion:'cashneuro-operator-statement-source/1' as const});
 approvals.set(handle,{sources:Object.freeze(sources.map(({profile,key})=>Object.freeze({profile:Object.freeze({...profile}),key:Uint8Array.from(key)})))});
 return handle;
}
export function openOperatorStatementArchive(p:Approval,key:Uint8Array):OperatorStatementArchive{
 validateSource(p,key);return issue([{profile:p,key}]);
}
/** Canonical bank order pins each independent descriptor slot. No first-match
 * routing between overlapping profiles, shared key, wildcard, or plaintext
 * SQL metadata without a matching independent receipt. */
export function isDistinctOperatorStatementRegistry(ps:readonly Approval[]):boolean{
 return ps.length>=2&&ps.length<=maxOperatorStatementSources&&ps.every((p,i)=>!i||
  ps[i-1]!.sourceBank<p.sourceBank||ps[i-1]!.sourceBank===p.sourceBank&&ps[i-1]!.profileId<p.profileId)&&
  new Set(ps.map(p=>p.profileId)).size===ps.length&&new Set(ps.map(p=>p.keyId)).size===ps.length;
}
export function openOperatorStatementArchiveRegistry(sources:readonly Source[]):OperatorStatementArchive{
 const deny=():never=>{throw new TypeError('STATEMENT_SOURCE_REGISTRY_INVALID');};
 if(!Array.isArray(sources)||sources.length<2||sources.length>maxOperatorStatementSources)return deny();
 const entries:Source[]=[];
 for(const s of sources){
  if(!s||Object.getPrototypeOf(s)!==Object.prototype||Reflect.ownKeys(s).length!==2)return deny();
  const pd=Object.getOwnPropertyDescriptor(s,'profile'),kd=Object.getOwnPropertyDescriptor(s,'key');
  if(!pd?.enumerable||!Object.hasOwn(pd,'value')||!pd.value||!kd?.enumerable||!Object.hasOwn(kd,'value')||!(kd.value instanceof Uint8Array))return deny();
  const p=Object.freeze({...pd.value}) as Approval,key:Uint8Array=kd.value;validateSource(p,key);
  if(key.every(b=>b===0)||entries.some(e=>e.key.every((b,i)=>b===key[i])))return deny();
  entries.push({profile:p,key});
 }
 if(!isDistinctOperatorStatementRegistry(entries.map(s=>s.profile)))return deny();
 return issue(entries);
}
/** HTTP fixture can only consume a separately pinned artificial operator
 * proof and the configured single owner, generation, files AND accounts. */
export function openSyntheticStatementArchiveForHttp(key:Uint8Array,scope:SyntheticScope):OperatorStatementArchive{
 if(!/^synthetic-source-archive-[a-f0-9]{16}$/u.test(scope.ownerId)||!uuid.test(scope.generation)||
    !Array.isArray(scope.files)||!scope.files.length||scope.files.length>20||
    scope.files.some(f=>!uuid.test(f.fileId)||!uuid.test(f.accountId))||new Set(scope.files.map(f=>f.fileId)).size!==scope.files.length)
  throw new TypeError('STATEMENT_SOURCE_FIXTURE_INVALID');
 const handle=openOperatorStatementArchive({sourceBank:'tbank',profileId:'synthetic-http-archive',verifierId:'independent-http-example',
  keyId:'synthetic-http-receipt',hash:'8'.repeat(64),authority:'trusted_declaration_reader',sourceZone:'Europe/Moscow',tzdb:process.versions.tz!},key);
 approvals.get(handle)!.scope=Object.freeze({ownerId:scope.ownerId,generation:scope.generation,
  files:Object.freeze(scope.files.map(f=>Object.freeze({fileId:f.fileId,accountId:f.accountId})))});
 return handle;
}
export function retireOperatorStatementArchive(h:OperatorStatementArchive){
 const a=approvals.get(h);approvals.delete(h);for(const source of a?.sources??[])source.key.fill(0);
}
export function isOperatorStatementArchive(h:unknown):h is OperatorStatementArchive{
 return !!h&&typeof h==='object'&&approvals.has(h as OperatorStatementArchive);
}
/** Stable across reopening the SAME independently approved source. Neither
 * public archive tags nor a database row grant this binding. No key is exposed. */
/** Structural release candidate only; an independent signed deployment
 * permit still has to pin the registry binding and trust its operator.
 * Do not turn a scoped fixture or zero/shared key into a live grant. */
export function isOperatorStatementArchiveReleaseCandidate(h:OperatorStatementArchive):boolean{
 const a=approvals.get(h);return !!a&&!a.scope&&a.sources.every(({profile,key},i)=>
  key.byteLength===32&&key.some(x=>x!==0)&&!a.sources.slice(0,i).some(x=>x.key.every((b,j)=>b===key[j]))&&
  profile.tzdb===process.versions.tz)&&
  (a.sources.length===1||isDistinctOperatorStatementRegistry(a.sources.map(s=>s.profile)));
}
export function operatorStatementArchiveBinding(h:OperatorStatementArchive):string|undefined{
 const a=approvals.get(h);if(!a)return undefined;
 const pins=a.sources.map(s=>createHmac('sha256',s.key).update('cashneuro/application-source-binding/1:').update(
  recognitionDigest({profile:s.profile,scope:a.scope??null})).digest('hex'));
 // Preserve the exact existing single-profile C10 namespace across upgrades.
 return pins.length===1?pins[0]:recognitionDigest({version:'cashneuro/application-registry-binding/2',pins});
}
export function operatorStatementArchiveAllowsOwner(h:OperatorStatementArchive,owner:string):boolean{
 const a=approvals.get(h);return !!a&&(!a.scope||a.scope.ownerId===owner);
}
export function operatorStatementArchiveAllowsWindow(h:OperatorStatementArchive,owner:string,generation:string,accountId?:string):boolean{
 const a=approvals.get(h);return !!a&&(!a.scope||a.scope.ownerId===owner&&a.scope.generation===generation&&
  (accountId===undefined||a.scope.files.some(f=>f.accountId===accountId)));
}
type PrivateEvidence=Readonly<{digest:string;verify:(gate:Omit<Gate,'key'|'profiles'>)=>boolean}>;
/** A single bounded SELECT in the caller's existing authorized transaction.
 * No signing, writes, URL/file access, raw bank document or enumeration of all
 * accounts. The verifier digest is supplied only by the independent operator. */
export async function readOperatorStatementArchive(h:OperatorStatementArchive,db:PoolClient,
 owner:string,generation:string,ids:readonly string[]):Promise<ReadonlyMap<string,PrivateEvidence>> {
 const admission=approvals.get(h),out=new Map<string,PrivateEvidence>();
 if(!admission||!ids.length||ids.length>1000)return out;
 const scope=admission.scope;
 if(scope&&(scope.ownerId!==owner||scope.generation!==generation))return out;
 const requested=scope?ids.filter(id=>scope.files.some(f=>f.fileId===id)):ids;
 if(!requested.length)return out;
 const sources=new Map(admission.sources.map(s=>[s.profile.profileId,s] as const));
 // The corresponding operator trigger takes the exclusive transaction lock.
 // Never wait behind a mutation: its evidence is unavailable to this read.
 // READ COMMITTED makes the next SELECT see a previously committed withdrawal.
 const locked=await db.query(`SELECT pg_try_advisory_xact_lock_shared(hashtextextended('statement-source-archive/v1:'||$1::text,0)) AS admitted
  WHERE current_user='finance_api' AND current_setting('app.user_id',true)=$1 AND current_setting('transaction_isolation')='read committed'
   AND has_table_privilege(to_regclass('finance.statement_source_attestation'),'SELECT')`,[owner]);
 if(locked.rowCount!==1||locked.rows[0]?.admitted!==true)return out;
 const rows=await db.query(`SELECT a.user_id,a.generation,a.batch_id,a.file_id,a.account_id,a.profile_id,a.profile_hash,a.key_id,f.bank,
  a.authority,a.basis,to_char(a.from_day,'YYYY-MM-DD') AS d_from,to_char(a.through_day,'YYYY-MM-DD') AS d_through,
  a.declared_rows,a.source_state_digest,a.source_rows_digest,a.source_zone,a.tzdb,a.window_start,a.window_end_exclusive,
  a.closed_at,a.receipt_mac,a.verification_digest
  FROM finance.statement_source_attestation a
  JOIN finance.ingestion_file f ON (f.user_id,f.id,f.batch_id)=(a.user_id,a.file_id,a.batch_id)
  JOIN finance.ingestion_batch b ON (b.user_id,b.id,b.generation)=(a.user_id,a.batch_id,a.generation)
  JOIN finance.account account ON (account.user_id,account.id,account.bank_id)=(a.user_id,a.account_id,f.bank)
  JOIN jsonb_to_recordset($4::jsonb) p(bank text,verifier text,profile text,hash text,key text,authority text,zone text,tzdb text)
   ON (f.bank,a.verifier_id,a.profile_id,a.profile_hash,a.key_id,a.authority,a.source_zone,a.tzdb)=
      (p.bank,p.verifier,p.profile,p.hash,p.key,p.authority,p.zone,p.tzdb)
  WHERE a.user_id=$1 AND a.user_id=current_setting('app.user_id',true) AND a.generation=$2 AND a.file_id=ANY($3::uuid[])
   AND NOT f.blocked AND f.cancelled_at IS NULL AND b.status IN ('completed','partial')
   AND a.archive_version=1 AND a.basis='operation' LIMIT 1001`,
   [owner,generation,requested,JSON.stringify(admission.sources.map(({profile:p})=>({bank:p.sourceBank,verifier:p.verifierId,
     profile:p.profileId,hash:p.hash,key:p.keyId,authority:p.authority,zone:p.sourceZone,tzdb:p.tzdb})))]);
 if(rows.rows.length>1000||approvals.get(h)!==admission)return out;
 for(const r of rows.rows){
  const source=sources.get(r.profile_id);if(!source||source.profile.sourceBank!==r.bank)continue;
  const p=source.profile,profiles=new Map([[p.profileId,p]]);
  if(scope&&!scope.files.some(f=>f.fileId===r.file_id&&f.accountId===r.account_id))continue;
  const declaration=Object.freeze({version:statementCalendarReceiptVersion,ownerId:r.user_id,generation:r.generation,batchId:r.batch_id,
   fileId:r.file_id,accountId:r.account_id,basis:r.basis,from:r.d_from,through:r.d_through,declaredRows:r.declared_rows,
   sourceStateDigest:r.source_state_digest,authority:r.authority,profileId:r.profile_id,profileHash:r.profile_hash,keyId:r.key_id,
   sourceZone:r.source_zone,tzdb:r.tzdb,windowStart:r.window_start.toISOString(),windowEndExclusive:r.window_end_exclusive.toISOString(),
   closedAt:r.closed_at.toISOString(),sourceRowsDigest:r.source_rows_digest});
  const receipt=Object.freeze({declaration,mac:r.receipt_mac});
  out.set(r.file_id,Object.freeze({digest:recognitionDigest({policy:h.archiveVersion,verifier:p.verifierId,
   bank:p.sourceBank,evidence:r.verification_digest,receipt}),verify:(gate:Omit<Gate,'key'|'profiles'>)=>
   approvals.get(h)===admission&&verifyStatementCalendarReceipt(receipt,{...gate,profiles,key:source.key}).status==='matched'}));
 }
 return out;
}
