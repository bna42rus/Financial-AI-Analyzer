/** Private, read-only reconciliation of post-archive uncertain dispatches.
 * Existing request fingerprint and commercial reservation are mandatory; a
 * signed financial answer or a missing provider response proves neither. */
import {app,binding,blocked,exact,fields,hex,inspectClosedRestoreSnapshot,latest,need,Refusal,timestamp,uuid,validateJob} from './private-restore-readback.mjs';

const version='recognition-private-dispatch/1';
const kind='unresolved_dispatch';
const opaque=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u;
const step=/^(?:gate|plan|assistant_[012]|classification)$/u;
const project=/^[a-z0-9._/-]{1,80}$/u;
const provider=/^[A-Za-z0-9._/-]{1,160}$/u;
const requestModel=/^[A-Za-z0-9._:/-]{1,256}$/u;
const model=/^[A-Za-z0-9._-]{1,100}$/u;
const atoms=/^[1-9][0-9]{0,29}$/u;
const requestState=/^(?:sent|unknown|failed)$/u;
const costState=/^(?:reserved|unknown)$/u;
const exactUtcStamp=x=>typeof x==='string' && x.length===27 && /\.\d{6}Z$/u.test(x) &&
  timestamp(x.slice(0,23)+'Z');
const stamps=['dispatchedAt','projectPeriodStart','anchorAt','budgetPeriodStart','requestAnchorAt','requestPeriodStart'];
const eventFields=['kind','sequence','observedAt','ownerId','requestId','step','fingerprint','requestState',
  'reservationState','reservedAtoms','projectId','provider','requestModel','quotedModel','dispatchUntil',...stamps];

function verifiedAdvances(raw,job,head){
  const n=Number(BigInt(head.through)-BigInt(job.offset));
  need(fields(raw,[...binding,'through','tip','events']) && binding.every(k=>raw[k]===job[k]) &&
    raw.through===head.through && raw.tip===head.tip && Array.isArray(raw.events) &&
    Object.getPrototypeOf(raw.events)===Array.prototype && raw.events.length===n &&
    Reflect.ownKeys(raw.events).length===n+1,'DISPATCH_WINDOW_INCOMPLETE');
  let prior=job.archiveAt;
  const seen=new Set();
  return Object.freeze(Array.from({length:n},(_,i)=>{
    const property=Object.getOwnPropertyDescriptor(raw.events,String(i));
    need(property?.enumerable===true && 'value' in property,'DISPATCH_WINDOW_INCOMPLETE');
    const e=property.value;
    need(fields(e,eventFields) && e.kind===kind && e.sequence===(BigInt(job.offset)+BigInt(i+1)).toString() &&
      timestamp(e.observedAt) && e.observedAt>job.archiveAt && e.observedAt>=prior && e.observedAt<=head.observedAt &&
      exact(opaque,e.ownerId) && exact(uuid,e.requestId) && exact(step,e.step) && exact(hex,e.fingerprint) &&
      exact(requestState,e.requestState) && exact(costState,e.reservationState) && exact(atoms,e.reservedAtoms) &&
      exact(project,e.projectId) && exact(provider,e.provider) && exact(requestModel,e.requestModel) && exact(model,e.quotedModel) &&
      stamps.every(k=>exactUtcStamp(e[k])) &&
      (e.dispatchUntil===null || exactUtcStamp(e.dispatchUntil)),'DISPATCH_ADVANCE_INVALID');
    const slot=JSON.stringify([e.ownerId,e.requestId,e.step]);
    need(!seen.has(slot),'DISPATCH_ADVANCE_INVALID');
    seen.add(slot);prior=e.observedAt;
    return Object.freeze({...e});
  }));
}

const checkSql=`SELECT EXISTS(
 SELECT FROM commerce.analyzer_request r
 JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step)
 JOIN commerce.ai_project_budget p ON (p.project_id,p.period_start)=(c.project_id,c.project_period_start)
 JOIN commerce.ai_user_budget u ON (u.user_id,u.anchor_at,u.period_start)=(c.user_id,c.anchor_at,c.period_start)
 WHERE r.user_id=$1 AND r.request_id=$2::uuid AND r.step=$3
   AND r.fingerprint=$4 AND r.state=$5 AND r.usage_state='unknown'
   AND r.input_tokens IS NULL AND r.output_tokens IS NULL AND r.model_version IS NULL
   AND r.dispatched_at=$6::timestamptz AND r.provider=$7
   AND c.state=$8 AND c.reserved_atoms=$9::numeric AND c.project_id=$10
   AND c.project_period_start=$11::timestamptz AND c.anchor_at=$12::timestamptz AND c.period_start=$13::timestamptz
   AND c.dispatch_until IS NOT DISTINCT FROM $14::timestamptz AND c.quoted_model_version=$15
   AND c.settled_atoms IS NULL AND c.reported_input_tokens IS NULL AND c.reported_output_tokens IS NULL
   AND c.reported_model_version IS NULL
   AND r.anchor_at=$16::timestamptz AND r.period_start=$17::timestamptz AND r.model=$18
   AND p.reserved_atoms=(SELECT coalesce(sum(x.reserved_atoms),0)
     FROM commerce.ai_cost_reservation x WHERE (x.project_id,x.project_period_start)=(p.project_id,p.period_start)
      AND x.state IN ('reserved','unknown'))
   AND u.reserved_atoms=(SELECT coalesce(sum(x.reserved_atoms),0)
     FROM commerce.ai_cost_reservation x WHERE (x.user_id,x.anchor_at,x.period_start)=(u.user_id,u.anchor_at,u.period_start)
      AND x.step<>'classification' AND x.state IN ('reserved','unknown'))
) AS ok`;

/** SQL evidence only. Use with a private read-only operator transaction.
 * Standalone true does not certify external advancement or dispatch safety. */
export async function readUnresolvedDispatchHold(db,e){
  const r=await db.query(checkSql,[e.ownerId,e.requestId,e.step,e.fingerprint,e.requestState,e.dispatchedAt,e.provider,
    e.reservationState,e.reservedAtoms,e.projectId,e.projectPeriodStart,e.anchorAt,e.budgetPeriodStart,e.dispatchUntil,e.quotedModel,
    e.requestAnchorAt,e.requestPeriodStart,e.requestModel]);
  return r.rows.length===1 && r.rows[0].ok===true;
}

/** Outside any app environment. Both injected adapters are trusted code:
 * jobSource independently identifies archive and destination; authority
 * authenticates complete current external advancement with issuer/retention.
 * Arbitrary files/documents, archived journals and raw caller flags aren't
 * authorities. No deployment-specific source or reconciliation write here. */
export function createPrivateDispatchInspector({jobSource,authority,target}={}){
  return async function inspect(){
    if(typeof jobSource?.readMeasuredJob!=='function' || typeof authority?.readCurrentVerifiedHead!=='function' ||
        typeof authority?.readVerifiedWindow!=='function' || typeof target?.connect!=='function')return blocked('INDEPENDENT_SOURCE_REQUIRED');
    try {
      const job=validateJob(await jobSource.readMeasuredJob(),version);
      const head=await latest(authority,job);
      const advances=verifiedAdvances(await authority.readVerifiedWindow(head),job,head);
      await inspectClosedRestoreSnapshot(target,job,async db=>{
        for(const e of advances)need(await readUnresolvedDispatchHold(db,e),'UNCERTAIN_DISPATCH_HOLD_MISSING');
        const again=await latest(authority,job);
        need(again.through===head.through && again.tip===head.tip && again.observedAt>=head.observedAt,'EXTERNAL_HEAD_MOVED');
      });
      return Object.freeze({...app,status:advances.length?'UNRESOLVED_DISPATCH_HOLDS_OBSERVED':'NO_UNRESOLVED_ADVANCES_OBSERVED',
        checked:advances.length,code:'POSTGRES_DISPATCH_RESTORE_NOT_ATTESTED'});
    } catch(e) {return blocked(e instanceof Refusal?e.message:'VERIFICATION_FAILED');}
  };
}
