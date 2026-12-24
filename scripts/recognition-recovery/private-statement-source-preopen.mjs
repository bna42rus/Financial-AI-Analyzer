/** Private, non-authorizing post-restore retirement readback for 0074/0080.
 * A journal from inside a backup cannot certify the current source lifecycle.
 * No signing, source retrieval, grant mutation or application boot occurs here. */
import {app,binding,blocked,exact,fields,hex,inspectClosedRestoreSnapshot,latest,need,Refusal,timestamp,uuid,validateJob} from './private-restore-readback.mjs';

const version='recognition-private-statement-source/1';
const ownerId=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u;
const kinds=Object.freeze({
  source_file_retired:['ownerId','generation','fileId'],
  source_receipt_retired:['ownerId','generation','fileId','receiptDigest']
});
function eventsIn(raw,job,head){
  const n=Number(BigInt(head.through)-BigInt(job.offset));
  need(fields(raw,[...binding,'through','tip','events']) && binding.every(k=>raw[k]===job[k]) &&
    raw.through===head.through && raw.tip===head.tip && Array.isArray(raw.events) &&
    Object.getPrototypeOf(raw.events)===Array.prototype && raw.events.length===n &&
    Reflect.ownKeys(raw.events).length===n+1,'SOURCE_WINDOW_INCOMPLETE');
  let previous=job.archiveAt;const seen=new Set();
  return Object.freeze(Array.from({length:n},(_,i)=>{
    const d=Object.getOwnPropertyDescriptor(raw.events,String(i));
    need(d?.enumerable===true && 'value' in d,'SOURCE_WINDOW_INCOMPLETE');
    const e=d.value,kind=Object.getOwnPropertyDescriptor(e??{},'kind')?.value;
    need(typeof kind==='string' && Object.hasOwn(kinds,kind),'SOURCE_SCOPE_UNSUPPORTED');
    need(fields(e,['kind','sequence','retiredAt',...kinds[kind]]) &&
      e.sequence===(BigInt(job.offset)+BigInt(i+1)).toString() &&
      timestamp(e.retiredAt) && e.retiredAt>job.archiveAt && e.retiredAt>=previous && e.retiredAt<=head.observedAt &&
      exact(ownerId,e.ownerId) && exact(uuid,e.generation) && exact(uuid,e.fileId) &&
      (kind==='source_file_retired'||exact(hex,e.receiptDigest)),'SOURCE_WINDOW_INVALID');
    const key=JSON.stringify([e.kind,e.ownerId,e.generation,e.fileId,e.receiptDigest??null]);
    need(!seen.has(key),'SOURCE_WINDOW_INVALID');seen.add(key);previous=e.retiredAt;
    return Object.freeze({...e});
  }));
}
const retirementSql=`WITH marks AS (SELECT * FROM jsonb_to_recordset($1::jsonb)
 AS m(owner_id text,generation uuid,file_id uuid,receipt_digest text))
SELECT NOT EXISTS (SELECT FROM finance.statement_source_operation_grant) AS grants_retired,
       NOT EXISTS (SELECT FROM finance.statement_source_attestation a JOIN marks m
        ON (a.user_id,a.generation,a.file_id)=(m.owner_id,m.generation,m.file_id)
        WHERE m.receipt_digest IS NULL OR
        encode(sha256(convert_to(a.receipt_mac,'UTF8')),'hex')=m.receipt_digest) AS receipts_retired`;

/** Check only opaque exact scopes and boolean outcomes. File retirement
 * invalidates the entire file attestation; receipt retirement invalidates a
 * particular version, not an independently authorized replacement receipt.
 * Every old capability grant must be retired, even if its expiry is future
 * and the external retirement window is empty. This does not retire anything. */
export async function readStatementSourceRetirements(db,events){
  const denied=()=>Object.freeze({grantsRetired:false,receiptsRetired:false});
  if(!Array.isArray(events)||events.length>256)return denied();
  for(const e of events)if(!e||!Object.hasOwn(kinds,e.kind)||
    !exact(ownerId,e.ownerId)||!exact(uuid,e.generation)||!exact(uuid,e.fileId)||
    (e.kind==='source_receipt_retired'?!exact(hex,e.receiptDigest):Object.hasOwn(e,'receiptDigest')))return denied();
  const scopes=events.map(e=>({owner_id:e.ownerId,generation:e.generation,file_id:e.fileId,
    receipt_digest:e.kind==='source_receipt_retired'?e.receiptDigest:null}));
  const r=await db.query(retirementSql,[JSON.stringify(scopes)]);
  return Object.freeze({grantsRetired:r.rows.length===1 && r.rows[0].grants_retired===true,
    receiptsRetired:r.rows.length===1 && r.rows[0].receipts_retired===true});
}

/** Same closed private Unix-only operator boundary as erasure/dispatch.
 * A separate real authority must authenticate complete external advancement
 * and its fresh challenge. No JSON, fixture key, DB value or bare flag can
 * create that authority. A positive readback still leaves KEEP_CLOSED. */
export function createPrivateStatementSourceInspector({jobSource,authority,target}={}){
  return async function inspect(){
    if(typeof jobSource?.readMeasuredJob!=='function'||typeof authority?.readCurrentVerifiedHead!=='function'||
      typeof authority?.readVerifiedWindow!=='function'||typeof target?.connect!=='function')return blocked('INDEPENDENT_SOURCE_REQUIRED');
    try{
      const job=validateJob(await jobSource.readMeasuredJob(),version);
      const head=await latest(authority,job);
      const events=eventsIn(await authority.readVerifiedWindow(head),job,head);
      await inspectClosedRestoreSnapshot(target,job,async db=>{
        const result=await readStatementSourceRetirements(db,events);
        need(result.grantsRetired,'RESTORED_SOURCE_GRANTS_REMAIN');
        need(result.receiptsRetired,'RETIRED_SOURCE_RECEIPTS_REMAIN');
      });
      const again=await latest(authority,job);
      need(again.through===head.through&&again.tip===head.tip&&again.observedAt>=head.observedAt,'EXTERNAL_HEAD_MOVED');
      return Object.freeze({...app,status:'SOURCE_RETIREMENT_POSTCONDITIONS_OBSERVED',checked:events.length,
        code:'POSTGRES_STATEMENT_SOURCE_RESTORE_NOT_ATTESTED'});
    }catch(error){return blocked(error instanceof Refusal?error.message:'VERIFICATION_FAILED');}
  };
}
