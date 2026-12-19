/** Shared operator-only pinned archive, external head and private SQL readback. */
import { randomUUID } from 'node:crypto';
import { erasureWriterAclIntact } from './erasure-writer-acl.ts';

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
function validateJob(x,version) {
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

async function inspectClosedRestoreSnapshot(target,job,observe) {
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
    const incarnation=await closed(db,job);
    const value=await observe(db,incarnation);
    await db.query('COMMIT');transaction=false;
    await readOnly();
    need(await closed(db,job)===incarnation,'TARGET_INCARNATION_CHANGED');
    await db.query('COMMIT');transaction=false;
    return value;
  } catch(error) {
    if(transaction)try {await db.query('ROLLBACK');} catch {destroy=true;}
    throw error;
  } finally {db.release(destroy);}
}
export {app,binding,blocked,counter,exact,fields,hex,inspectClosedRestoreSnapshot,latest,need,Refusal,timestamp,uuid,validateJob};
