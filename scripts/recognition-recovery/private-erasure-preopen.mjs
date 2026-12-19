// Operator-only, read-only inspection. Neither this module nor its evidence can
// open a database, start a worker, authorize replay, or certify an external issuer.
import { randomUUID } from 'node:crypto';
import { erasureWriterAclIntact } from './erasure-writer-acl.ts';

const version = 'recognition-private-erasure/1';
const hex = /^[0-9a-f]{64}$/u;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const decimal = /^(?:0|[1-9][0-9]{0,18})$/u;
const exact = (re, value) => typeof value === 'string' && !value.includes('\n') && re.test(value);
const counter = value => exact(decimal, value) && BigInt(value) <= 9223372036854775807n;
const timestamp = v => typeof v === 'string' && v.length === 24 && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const maxWindow = 256;
class Refusal extends Error {}
function need(ok, code) { if (!ok) throw new Refusal(code); }
function fields(o, keys) {
  return o !== null && typeof o === 'object' && Object.getPrototypeOf(o) === Object.prototype &&
    Reflect.ownKeys(o).length === keys.length && keys.every(k => {
      const d = Object.getOwnPropertyDescriptor(o, k); return d?.enumerable === true && 'value' in d;
    });
}
const binding = ['version','journalId','archiveSha256','archiveAt','offset'];
const headFields = [...binding,'through','tip','observedAt','challenge'];
const roleNames = ['finance_api','control_api','mail_finance','mail_control'];
const jobs = [...binding,'targetDatabase','targetSystemId'];
const app = Object.freeze({allowApplicationRead:false,allowDispatch:false,policy:'KEEP_CLOSED'});
function blocked(code) { return Object.freeze({...app,status:'BLOCKED',code}); }
function validateJob(x) {
  need(fields(x,jobs) && x.version === version && exact(uuid,x.journalId) && exact(hex,x.archiveSha256) &&
    timestamp(x.archiveAt) && counter(x.offset) && exact(/^[a-z][a-z0-9_]{0,62}$/u,x.targetDatabase) &&
    exact(/^[1-9][0-9]{0,19}$/u,x.targetSystemId) && BigInt(x.targetSystemId) <= 18446744073709551615n,'JOB_NOT_PINNED');
  return Object.freeze({...x});
}
async function latest(authority,job) {
  const challenge = randomUUID(), start = Date.now();
  const raw = await authority.readCurrentVerifiedHead(Object.freeze({challenge,journalId:job.journalId,archiveSha256:job.archiveSha256}));
  const now = Date.now();
  need(fields(raw,headFields) && binding.every(k => raw[k] === job[k]) && raw.challenge === challenge &&
    counter(raw.through) && BigInt(raw.through) >= BigInt(job.offset) && BigInt(raw.through)-BigInt(job.offset) <= BigInt(maxWindow) &&
    timestamp(raw.observedAt) && raw.observedAt > job.archiveAt && Date.parse(raw.observedAt) >= start-5000 &&
    Date.parse(raw.observedAt) <= now+5000 && now >= start && now-start <= 30000 && exact(hex,raw.tip),'EXTERNAL_HEAD_NOT_CURRENT');
  return Object.freeze({...raw});
}
const byKind = {
  owner_deleted:['ownerId'],generation_retired:['ownerId','generation','currentGeneration'],
  chat_deleted:['ownerId','generation','chatId','chatEpoch'],
  message_deleted:['ownerId','generation','chatId','chatEpoch','messageId','erasureRevision']
};
function readEvents(raw,job,head) {
  need(fields(raw,[...binding,'through','tip','events']) && binding.every(k=>raw[k]===job[k]) &&
    raw.through===head.through && raw.tip===head.tip && Array.isArray(raw.events) &&
    Object.getPrototypeOf(raw.events)===Array.prototype && raw.events.length===Number(BigInt(head.through)-BigInt(job.offset)) &&
    Reflect.ownKeys(raw.events).length===raw.events.length+1,'WINDOW_INCOMPLETE');
  let previousTime=job.archiveAt; const seen=new Set();
  // Copy every record before the next await (no mutable adapter-owned input).
  return Object.freeze(Array.from({length:raw.events.length},(_,i)=>{
    const d=Object.getOwnPropertyDescriptor(raw.events,String(i));
    need(d?.enumerable===true && 'value' in d,'WINDOW_INCOMPLETE');
    const e=d.value, kind=Object.getOwnPropertyDescriptor(e??{},'kind')?.value;
    need(typeof kind==='string' && Object.hasOwn(byKind,kind),'SCOPE_UNSUPPORTED');
    const ks=byKind[kind];
    need(fields(e,['kind','sequence','erasedAt',...ks]) && e.sequence===(BigInt(job.offset)+BigInt(i+1)).toString() &&
      timestamp(e.erasedAt) && e.erasedAt>job.archiveAt && e.erasedAt>=previousTime && e.erasedAt<=head.observedAt &&
      ks.every(k=>k==='erasureRevision' ? counter(e[k]) && e[k]!=='0' : exact(uuid,e[k])) &&
      (kind!=='generation_retired'||e.currentGeneration!==e.generation),'WINDOW_INVALID');
    const key=JSON.stringify([e.kind,e.ownerId,e.generation??null,e.chatId??null,e.chatEpoch??null,e.messageId??null]);
    need(!seen.has(key),'WINDOW_INVALID'); seen.add(key);
    previousTime=e.erasedAt;
    return Object.freeze({...e});
  }));
}

// No TCP-private restore fallback. Inspect the actual cluster/database, runtime
// ACLs and existing sessions. A filtered RLS view is never proof of absence.
const closureSQL = `SELECT current_database()=$1 AND (SELECT system_identifier::text FROM pg_catalog.pg_control_system())=$2
 AND current_setting('listen_addresses')='' AND session_user=current_user
 AND (SELECT rolsuper OR rolbypassrls FROM pg_catalog.pg_roles WHERE rolname=current_user)
 AND (SELECT count(*)=4 AND bool_and(NOT rolcanlogin AND NOT has_database_privilege(oid,current_database(),'CONNECT'))
      FROM pg_catalog.pg_roles WHERE rolname=ANY($3::text[]))
 AND NOT EXISTS(SELECT FROM pg_catalog.pg_roles WHERE rolcanlogin AND rolname<>session_user
                AND has_database_privilege(oid,current_database(),'CONNECT'))
 AND NOT EXISTS(SELECT FROM pg_catalog.pg_stat_activity WHERE datname=current_database()
                AND pid<>pg_backend_pid() AND backend_type='client backend')
 AND NOT EXISTS(SELECT FROM pg_catalog.pg_prepared_xacts WHERE database=current_database()) AS ok,
 (SELECT oid::text FROM pg_catalog.pg_database WHERE datname=current_database()) AS db_oid,
 extract(epoch from pg_postmaster_start_time())::text AS started`;
async function closed(db,job) {
  const r=await db.query(closureSQL,[job.targetDatabase,job.targetSystemId,roleNames]);
  const v=r.rows[0];
  need(r.rows.length===1 && v.ok===true && exact(/^[1-9][0-9]{0,9}$/u,v.db_oid) &&
    exact(/^[0-9]{1,14}(?:[.][0-9]{1,6})?$/u,v.started),'PRIVATE_TARGET_NOT_CLOSED');
  need(await erasureWriterAclIntact(db),'ERASURE_WRITER_ACL_CHANGED');
  return v.db_oid+':'+v.started;
}

// Only static table names. Generation/owner terminal proofs conservatively
// require NO remaining analyzer state for this owner rather than interpreting
// sealed siblings or presuming a retained artifact belongs to a newer lifetime.
const rootTables = ['analyzer_chat','analyzer_message','analyzer_provider_plan','analyzer_task_book','analyzer_task_request',
  'analyzer_task_cancel','assistant_conversation','analyzer_task_cache','assistant_run','analyzer_dependency',
  'analyzer_statement_dependency','analyzer_obligation_dependency','analyzer_globals','analyzer_global_change'];
const accountClean = rootTables.map(t=>'NOT EXISTS(SELECT FROM finance.'+t+' WHERE user_id=$1)').join(' AND ');
const scopeTables = ['analyzer_message','analyzer_provider_plan','analyzer_task_book','analyzer_task_request','analyzer_task_cancel','assistant_conversation'];
const scopedClean = scopeTables.map(t=>'NOT EXISTS(SELECT FROM finance.'+t+' WHERE user_id=$1 AND chat_id=$3)').join(' AND ');
// Artifacts lacking chat_id cannot safely be assigned from the archive when
// their parent is gone. Check both direct target ids and owner-wide orphans.
const leafTables=[['analyzer_task_cache','request_id','analyzer_task_request'],['assistant_run','request_id','analyzer_task_request'],
  ['analyzer_dependency','message_id','analyzer_message'],['analyzer_statement_dependency','message_id','analyzer_message'],
  ['analyzer_obligation_dependency','message_id','analyzer_message']];
const orphanFree=leafTables.map(([t,key,parent])=>
  'NOT EXISTS(SELECT FROM finance.'+t+' a WHERE a.user_id=$1 AND NOT EXISTS(SELECT FROM finance.'+parent+' p WHERE p.user_id=a.user_id AND p.id=a.'+key+'))').join(' AND ');
const noRelabel = ['analyzer_message','analyzer_task_request'].map(t=>'NOT EXISTS(SELECT FROM finance.'+t+' WHERE user_id=$1 AND id=$5)').join(' AND ');
const noMovedPlan = 'NOT EXISTS(SELECT FROM finance.analyzer_provider_plan WHERE user_id=$1 AND request_id=$5)';
const hasOwner='EXISTS(SELECT FROM identity.auth_user WHERE id=$1)';
const hasCurrent='EXISTS(SELECT FROM finance.workspace WHERE user_id=$1 AND generation=$2::uuid)';
const queries=Object.freeze({
  owner_deleted:'SELECT NOT '+hasOwner+' AND NOT EXISTS(SELECT FROM finance.workspace WHERE user_id=$1) AND '+accountClean+' AS ok',
  generation_retired:'SELECT '+hasOwner+' AND '+hasCurrent+' AND '+accountClean+' AS ok',
  chat_deleted:'SELECT '+hasOwner+' AND '+hasCurrent+' AND NOT EXISTS(SELECT FROM finance.analyzer_chat WHERE user_id=$1 AND id=$3) AND '+scopedClean+' AND '+orphanFree+' AS ok',
  message_deleted:'SELECT '+hasOwner+' AND '+hasCurrent+' AND EXISTS(SELECT FROM finance.analyzer_chat WHERE user_id=$1 AND id=$3 AND epoch=$4 AND erasure_revision=$6::bigint) AND '+scopedClean+' AND '+orphanFree+' AND '+noRelabel+' AND '+noMovedPlan+' AS ok',
});
function args(e) {
  if(e.kind==='owner_deleted') return [e.ownerId];
  if(e.kind==='generation_retired') return [e.ownerId,e.currentGeneration];
  if(e.kind==='chat_deleted') return [e.ownerId,e.generation,e.chatId];
  return [e.ownerId,e.generation,e.chatId,e.chatEpoch,e.messageId,e.erasureRevision];
}

const onlyMarkedMessage = [
  ['analyzer_message','id'],['analyzer_task_request','id'],['analyzer_task_cancel','request_id'],['analyzer_provider_plan','request_id']
].map(([t,id])=>'NOT EXISTS(SELECT FROM finance.'+t+' WHERE user_id=$1 AND chat_id=$3 AND '+id+'<>$5)').join(' AND ');
const priorChat='EXISTS(SELECT FROM finance.analyzer_chat WHERE user_id=$1 AND id=$3 AND epoch=$4)';
const beforeQueries=Object.freeze({
  owner_deleted:'SELECT '+hasOwner+' AS ok',
  generation_retired:'SELECT '+hasOwner+' AND '+hasCurrent+' AS ok',
  chat_deleted:'SELECT '+hasOwner+' AND '+hasCurrent+' AND '+priorChat+' AS ok',
  message_deleted:'SELECT '+hasOwner+' AND '+hasCurrent+
    ' AND EXISTS(SELECT FROM finance.analyzer_chat WHERE user_id=$1 AND id=$3 AND epoch=$4 AND erasure_revision=$6::bigint-1)'+
    ' AND EXISTS(SELECT FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$3 AND id=$5) AND '+onlyMarkedMessage+' AS ok',
});

// Low-level SQL reader, for a private operator connection only. A true value
// here alone is never admissible evidence (no window, target or ACL proof).
export async function readErasurePostcondition(db,e,phase) {
  const prior=phase==='before';
  if(!prior && phase!=='after' || !Object.hasOwn(byKind,e.kind))return false;
  const params=prior && e.kind==='generation_retired'?[e.ownerId,e.generation]:
    prior && e.kind==='chat_deleted'?[e.ownerId,e.generation,e.chatId,e.chatEpoch]:args(e);
  const r=await db.query((prior?beforeQueries:queries)[e.kind],params);
  return r.rows.length===1 && r.rows[0].ok===true;
}

// A vanished chat id alone cannot distinguish a completed purge from private
// child rows being reattached elsewhere. Capture opaque BEFORE identifiers
// only; do not retain text, results, timestamps, cache values or user fields.
const childRoots=[['analyzer_message','id'],['analyzer_task_request','id'],['analyzer_task_cancel','request_id'],
  ['analyzer_provider_plan','request_id']];
const collectSql='SELECT '+childRoots.map(([t,key],i)=>
  'ARRAY(SELECT DISTINCT '+key+'::text FROM finance.'+t+' WHERE user_id=$1 AND chat_id=$2 ORDER BY 1 LIMIT 129) AS r'+i
).join(',');
async function captureChildren(db,e) {
  const r=await db.query(collectSql,[e.ownerId,e.chatId]);
  need(r.rows.length===1,'CHAT_CHILDREN_UNMEASURED');
  const ids=new Set();
  for(let i=0;i<childRoots.length;i++) {
    const values=r.rows[0]['r'+i];
    need(Array.isArray(values) && values.length<=128 && values.every(v=>exact(uuid,v)) &&
      new Set(values).size===values.length,'CHAT_CHILDREN_UNMEASURED');
    for(const id of values)ids.add(id);
  }
  return Object.freeze([...ids]);
}
const measuredGoneSql='SELECT '+[...childRoots,...leafTables.map(([t,key])=>[t,key])].map(([t,key])=>
  'NOT EXISTS(SELECT FROM finance.'+t+' WHERE user_id=$1 AND '+key+'=ANY($2::uuid[]))').join(' AND ')+' AS ok';
async function measuredChildrenGone(db,e,ids) {
  const r=await db.query(measuredGoneSql,[e.ownerId,ids]);
  need(r.rows.length===1 && r.rows[0].ok===true,'ERASURE_POSTCONDITION_MISSING');
}

async function observe(target,job,events,phase,pin) {
  const db=await target.connect();
  let transaction=false,destroy=false;
  try {
    const readOnly=async()=>{
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');transaction=true;
      await db.query("SET LOCAL search_path = pg_catalog");
      await db.query("SET LOCAL row_security = off");
      await db.query("SET LOCAL statement_timeout = '15s'");
      await db.query("SET LOCAL lock_timeout = '2s'");
    };
    await readOnly();
    const incarnation=await closed(db,job),children=new Map();
    need(pin===undefined || pin.incarnation===incarnation,'TARGET_INCARNATION_CHANGED');
    for(const e of events) {
      need(await readErasurePostcondition(db,e,phase),
        phase==='before'?'ERASURE_PREIMAGE_MISSING':'ERASURE_POSTCONDITION_MISSING');
      if(e.kind==='chat_deleted') {
        if(phase==='before')children.set(e.sequence,await captureChildren(db,e));
        else await measuredChildrenGone(db,e,pin.children.get(e.sequence));
      }
    }
    await db.query('COMMIT');transaction=false;
    await readOnly();
    need(await closed(db,job)===incarnation,'TARGET_INCARNATION_CHANGED');
    await db.query('COMMIT');transaction=false;
    return {incarnation,children};
  } catch(error) {
    if(transaction)try {await db.query('ROLLBACK');} catch {destroy=true;}
    throw error;
  } finally {db.release(destroy);}
}

/**
 * Construct only in the private restore job. jobSource independently measures
 * the archive file and pins backup offset and private target. authority is an
 * executable dependency that authenticates a fresh external high-watermark,
 * retention and an exact contiguous window, not a document from the restored
 * DB, request body or a fixture signer. No production issuer is present.
 *
 * Prepare BEFORE the separate authorized replay; invoke inspectApplied() once
 * afterwards. Restart, loss of a preimage, a moving journal, or unsupported
 * mixed/concurrent histories require a new private attempt, not a guess.
 * Neither stage can open a database or start a worker.
 */
export function createPrivateErasureInspector({jobSource,authority,target}={}) {
  const failure=e=>blocked(e instanceof Refusal?e.message:'VERIFICATION_FAILED');
  return async function prepare() {
    if(typeof jobSource?.readMeasuredJob!=='function' || typeof authority?.readCurrentVerifiedHead!=='function' ||
        typeof authority?.readVerifiedWindow!=='function' || typeof target?.connect!=='function')return blocked('INDEPENDENT_SOURCE_REQUIRED');
    try {
      const job=validateJob(await jobSource.readMeasuredJob());
      const head=await latest(authority,job);
      const events=readEvents(await authority.readVerifiedWindow(head),job,head);
      const pin=await observe(target,job,events,'before');
      let spent=false;
      return Object.freeze({...app,status:'ERASURE_BASELINE_OBSERVED',async inspectApplied(){
        if(spent)return blocked('BASELINE_CONSUMED');
        spent=true;
        try {
          await observe(target,job,events,'after',pin);
          const again=await latest(authority,job);
          need(again.through===head.through && again.tip===head.tip && again.observedAt>=head.observedAt,'EXTERNAL_HEAD_MOVED');
          return Object.freeze({...app,status:'ERASURE_POSTCONDITIONS_OBSERVED',checked:events.length,
            code:'POSTGRES_ERASURE_RESTORE_NOT_ATTESTED'});
        } catch(e) {return failure(e);}
      }});
    } catch(e) {return failure(e);}
  };
}
