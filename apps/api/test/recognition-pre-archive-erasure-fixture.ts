/** Synthetic restore acceptance only. This is not a deployed deletion journal,
 * its authentication service or a permission to start any application. */
import {createHmac,timingSafeEqual} from 'node:crypto';
import type {Pool} from 'pg';

type ChatScope=Readonly<{ownerId:string;generation:string;chatId:string;chatEpoch:string;priorErasureRevision:string}>;
export type SyntheticErasureMark=ChatScope&Readonly<{sequence:number;erasedAt:string;kind:'chat_lifetime_delete'}>;
type TrustedWindow=Readonly<{archiveSha256:string;beforeAt:string;throughAt:string;offset:number;through:number}>;
type Journal=TrustedWindow&Readonly<{version:'synthetic-recognition-erasure/1';marks:readonly SyntheticErasureMark[]}>;
const failure=(code:string):never=>{throw new TypeError(code);};
const blocked=()=>failure('SYNTHETIC_RESTORE_ERASURE_JOURNAL_INVALID');
const stateChanged=()=>failure('SYNTHETIC_RESTORE_ERASURE_SCOPE_CHANGED');
const closed=()=>failure('SYNTHETIC_RESTORE_TARGET_NOT_CLOSED');
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const hex=/^[a-f0-9]{64}$(?![\s\S])/u;
const stamp=/^(?:0|[1-9][0-9]{0,18})$(?![\s\S])/u;
const instant=(x:unknown):x is string=>typeof x==='string'&&
 /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const field=(x:object,k:string)=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&d.enumerable&&'value' in d;};
const fields=(x:Record<string,unknown>,keys:readonly string[])=>Reflect.ownKeys(x).length===keys.length&&keys.every(k=>field(x,k));
const dense=(value:unknown):value is readonly unknown[]=>Array.isArray(value)&&Object.getPrototypeOf(value)===Array.prototype&&
 value.length>=1&&value.length<=16&&Reflect.ownKeys(value).length===value.length+1&&
 Array.from({length:value.length},(_,i)=>field(value,String(i))).every(Boolean);
const number=(x:unknown):x is number=>Number.isSafeInteger(x)&&Number(x)>=0;
const ids=['ownerId','generation','chatId','chatEpoch'] as const;
const windowKeys=['archiveSha256','beforeAt','throughAt','offset','through'] as const;
const roleNames=['finance_api','control_api','mail_finance','mail_control'];

function mac(journal:Journal,verifyKey:Uint8Array){
 if(verifyKey.byteLength!==32)return blocked();
 const payload=[journal.version,journal.archiveSha256,journal.beforeAt,journal.throughAt,journal.offset,journal.through,
  journal.marks.map(mark=>[mark.kind,mark.sequence,mark.erasedAt,mark.ownerId,mark.generation,mark.chatId,mark.chatEpoch,mark.priorErasureRevision])];
 return createHmac('sha256',verifyKey).update('CashNeuro test-only restore deletion v1\0','utf8')
  .update(JSON.stringify(payload)).digest('hex');
}
export function signSyntheticErasureWindow(journal:Journal,fixtureKey:Uint8Array){
 return {journal,mac:mac(journal,fixtureKey)};
}
function verify(raw:unknown,expected:TrustedWindow,verifiedArchiveBytesDigest:string,fixtureKey:Uint8Array):readonly SyntheticErasureMark[]{
 if(!object(raw)||!fields(raw,['journal','mac'])||typeof raw.mac!=='string'||!hex.test(raw.mac)||!object(raw.journal))return blocked();
 const j=raw.journal;
 if(!fields(j,[...windowKeys,'version','marks'])||j.version!=='synthetic-recognition-erasure/1'||
  j.archiveSha256!==verifiedArchiveBytesDigest||typeof j.archiveSha256!=='string'||!hex.test(j.archiveSha256)||
  !windowKeys.every(key=>j[key]===expected[key])||!instant(j.beforeAt)||!instant(j.throughAt)||j.beforeAt>=j.throughAt||
  !number(j.offset)||!number(j.through)||!dense(j.marks)||j.through-j.offset!==j.marks.length)return blocked();
 const seen=new Set<string>();let last=j.beforeAt;
 const marks=j.marks.map((row:unknown,i:number)=>{
  if(!object(row)||!fields(row,[...ids,'sequence','erasedAt','kind','priorErasureRevision'])||row.kind!=='chat_lifetime_delete'||
   ids.some(k=>typeof row[k]!=='string'||!uuid.test(row[k] as string))||row.sequence!==Number(j.offset)+i+1||
   typeof row.priorErasureRevision!=='string'||!stamp.test(row.priorErasureRevision)||BigInt(row.priorErasureRevision)>9223372036854775807n||
   !instant(row.erasedAt)||row.erasedAt<=expected.beforeAt||row.erasedAt<last||row.erasedAt>expected.throughAt)return blocked();
  const identity=JSON.stringify(ids.map(k=>row[k]));if(seen.has(identity))return blocked();
  seen.add(identity);last=row.erasedAt;
  // Copy known metadata only; never retain the supplied object or extra fields.
  return Object.freeze({ownerId:String(row.ownerId),generation:String(row.generation),chatId:String(row.chatId),
   chatEpoch:String(row.chatEpoch),priorErasureRevision:row.priorErasureRevision,kind:row.kind,
   sequence:Number(row.sequence),erasedAt:row.erasedAt});
 });
 const canonical={version:j.version,archiveSha256:j.archiveSha256,beforeAt:j.beforeAt,throughAt:j.throughAt,
  offset:j.offset,through:j.through,marks} satisfies Journal;
 if(!timingSafeEqual(Buffer.from(raw.mac,'hex'),Buffer.from(mac(canonical,fixtureKey),'hex')))return blocked();
 return Object.freeze(marks);
}
async function assertClosedTarget(db:Pick<Pool,'query'>){
 const {rows:[r]}=await db.query<{closed:boolean}>(`SELECT
  current_setting('listen_addresses')='' AND current_database()='synthetic_recognition_pre_erasure' AND
  (SELECT count(*)=$2 AND bool_and(NOT rolcanlogin AND NOT has_database_privilege(rolname,current_database(),'CONNECT'))
   FROM pg_roles WHERE rolname=ANY($1::text[])) AS closed`,[roleNames,roleNames.length]);
 if(r?.closed!==true)closed();
}
export {assertClosedTarget as assertSyntheticPreArchiveClosed};

/** Read back the restored role/trigger privilege boundary. The restore job
 * checks this while all application logins are still closed. */
export async function assertSyntheticRestoredErasureWriterACL(db:Pick<Pool,'query'>){
 const {rows:[r]}=await db.query<{valid:boolean}>(`SELECT
  NOT (r.rolcanlogin OR r.rolbypassrls OR r.rolsuper OR r.rolinherit OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
   AND p.prosecdef AND p.proowner=r.oid
   AND NOT has_any_column_privilege(r.rolname,'finance.analyzer_message','SELECT')
   AND NOT has_column_privilege('finance_api','finance.analyzer_chat','erasure_revision','INSERT')
   AND NOT has_column_privilege('finance_api','finance.analyzer_chat','erasure_revision','UPDATE')
   AND NOT has_function_privilege('finance_api',p.oid,'EXECUTE')
   AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
   AND EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid='finance.analyzer_message'::regclass
    AND t.tgname='after_erased_messages' AND t.tgenabled IN ('O','A') AND NOT t.tgisinternal
    AND t.tgtype=8 AND t.tgoldtable='removed_analyzer_messages' AND t.tgfoid=p.oid) AS valid
  FROM pg_roles r CROSS JOIN pg_proc p
  WHERE r.rolname='analyzer_erasure_writer' AND p.oid=to_regprocedure('finance.advance_analyzer_chat_erasure_revision()')`);
 if(r?.valid!==true)failure('SYNTHETIC_RESTORE_ERASURE_WRITER_ACL_CHANGED');
}

export type SyntheticRestoredEdges=Readonly<{
 transactions:readonly string[];statements:readonly string[];cache:readonly ('gate'|'plan')[];
}>;

/** Exact, bounded edges for one existing synthetic message/claim. A zero
 * here is not evidence that deletion of this edge family was exercised. */
export async function readSyntheticRestoredEdges(db:Pick<Pool,'query'>,ownerId:string,requestId:string):Promise<SyntheticRestoredEdges>{
 const {rows:[r]}=await db.query<SyntheticRestoredEdges>(`SELECT
  ARRAY(SELECT transaction_id::text FROM finance.analyzer_dependency
   WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id LIMIT 129) AS transactions,
  ARRAY(SELECT file_id::text FROM finance.analyzer_statement_dependency
   WHERE user_id=$1 AND message_id=$2 ORDER BY file_id LIMIT 129) AS statements,
  ARRAY(SELECT step FROM finance.analyzer_task_cache
   WHERE user_id=$1 AND request_id=$2 ORDER BY step LIMIT 3) AS cache`,[ownerId,requestId]);
 const exactIds=(values:readonly string[])=>values.length<=128&&values.every(x=>typeof x==='string'&&uuid.test(x))&&new Set(values).size===values.length;
 if(!r||!Array.isArray(r.transactions)||!Array.isArray(r.statements)||!Array.isArray(r.cache)||!exactIds(r.transactions)||
  !exactIds(r.statements)||r.cache.length>2||r.cache.some(x=>x!=='gate'&&x!=='plan')||new Set(r.cache).size!==r.cache.length)
   return failure('SYNTHETIC_RESTORE_ERASURE_EDGE_EVIDENCE_INVALID');
 return Object.freeze({transactions:Object.freeze([...r.transactions]),statements:Object.freeze([...r.statements]),cache:Object.freeze([...r.cache])});
}


/** Apply the bounded signed fixture window in one transaction. Runtime roles
 * remain closed even after success: access/accounting watermarks are external
 * and deliberately not asserted by this fixture. */
export async function applySyntheticPreArchiveErasure(target:Pool,raw:unknown,expected:TrustedWindow,
 archiveDigest:string,fixtureKey:Uint8Array){
 const marks=verify(raw,expected,archiveDigest,fixtureKey);
 const db=await target.connect();
 try{
  await db.query('BEGIN');
  await assertClosedTarget(db);
  for(const entry of marks){
   const scope=[entry.ownerId,entry.chatId,entry.chatEpoch,entry.generation,entry.priorErasureRevision];
   const claimed=await db.query(`SELECT c.id FROM finance.analyzer_chat c JOIN finance.workspace w ON w.user_id=c.user_id
    WHERE c.user_id=$1 AND c.id=$2 AND c.epoch=$3 AND w.generation=$4 AND c.erasure_revision=$5::bigint
    FOR UPDATE OF c,w`,scope);
   if(claimed.rowCount!==1)return stateChanged();
   const {rows:[children]}=await db.query<{requests:string[];messages:string[]}>(`SELECT
    ARRAY(SELECT id FROM finance.analyzer_task_request WHERE user_id=$1 AND chat_id=$2 LIMIT 129) AS requests,
    ARRAY(SELECT id FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2 LIMIT 129) AS messages`,scope.slice(0,2));
   if(!children||children.requests.length>128||children.messages.length>128)return stateChanged();
   const erased=await db.query(`DELETE FROM finance.analyzer_chat
    WHERE user_id=$1 AND id=$2 AND epoch=$3 AND erasure_revision=$5::bigint
    AND EXISTS(SELECT 1 FROM finance.workspace WHERE user_id=$1 AND generation=$4)`,scope);
   if(erased.rowCount!==1)return stateChanged();
   const {rows:[retained]}=await db.query<{any:boolean}>(`SELECT EXISTS(
    SELECT 1 FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2
    UNION ALL SELECT 1 FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2
    UNION ALL SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND chat_id=$2
    UNION ALL SELECT 1 FROM finance.analyzer_task_book WHERE user_id=$1 AND chat_id=$2
    UNION ALL SELECT 1 FROM finance.analyzer_task_cancel WHERE user_id=$1 AND chat_id=$2
    UNION ALL SELECT 1 FROM finance.assistant_run WHERE user_id=$1 AND request_id=ANY($3::uuid[])
    UNION ALL SELECT 1 FROM finance.analyzer_task_cache WHERE user_id=$1 AND request_id=ANY($3::uuid[])
    UNION ALL SELECT 1 FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=ANY($4::uuid[])
    UNION ALL SELECT 1 FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=ANY($4::uuid[])
   ) AS any`,[...scope.slice(0,2),children.requests,children.messages]);
   if(retained?.any!==false)return stateChanged();
  }
  await assertClosedTarget(db);
  await db.query('COMMIT');
  return {applied:marks.length,runtime:'closed'} as const;
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
