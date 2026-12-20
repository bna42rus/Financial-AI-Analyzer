// Nonactive, pure contract proposal. These checks do not authorize a read,
// validate a signature, expand recurrence, compute money, or publish anything.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual as same} from 'node:util';

const frozenContract=JSON.parse(readFileSync(new URL('./contract.json',import.meta.url),'utf8'));
for(const value of Object.values(frozenContract))if(Array.isArray(value))Object.freeze(value);
export const contract=Object.freeze(frozenContract);
const dayMillis=86_400_000, nativeAmountMax=1_000_000_000_000_000n;
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(value);
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u.test(value);
const revision=value=>typeof value==='string'&&/^(?:0|[1-9][0-9]{0,18})$(?![\s\S])/u.test(value)&&BigInt(value)<=9_223_372_036_854_775_807n;
const instant=value=>typeof value==='string'&&/^[1-9][0-9]{0,17}$(?![\s\S])/u.test(value);
const day=value=>typeof value==='string'&&/^(?!0000)\d{4}-\d{2}-\d{2}$/u.test(value)&&
 Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const owner=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$(?![\s\S])/u.test(value);
const amount=value=>revision(value)&&value!=='0';
const direction=value=>value==='inflow'||value==='outflow';
const repetition=value=>['once','weekly','monthly','yearly'].includes(value);
const failure=reason=>Object.freeze({status:'held',reason,authorization:'NOT_GRANTED',legacyFallback:false});
function zone(value){
 if(typeof value!=='string'||value.length>80||!(/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/u.test(value)))return false;
 try{new Intl.DateTimeFormat('en',{timeZone:value});return true;}catch{return false;}
}
function record(value,keys){
 if(!value||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length)return null;
 const result={};
 for(const key of keys){
  const field=Object.getOwnPropertyDescriptor(value,key);
  if(!field||!field.enumerable||!Object.hasOwn(field,'value'))return null;
  result[key]=field.value;
 }
 return result;
}
function list(value,max){
 if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||value.length>max||Reflect.ownKeys(value).length!==value.length+1)return null;
 const rows=[];
 for(let i=0;i<value.length;i++){
  const p=Object.getOwnPropertyDescriptor(value,String(i));if(!p?.enumerable||!Object.hasOwn(p,'value'))return null;
  rows.push(p.value);
 }
 return rows;
}
function digest(domain,value){
 // SHA-256 here is a deterministic fingerprint, NOT authentication. Future
 // C10 still signs the enclosing receipt with its established mechanism.
 return createHash('sha256').update(contract.version+'\0'+domain+'\0').update(JSON.stringify(value)).digest('hex');
}
const ordered=(a,b)=>a<b?-1:a>b?1:0;
const identity=(id,asScheduled)=>id+':'+asScheduled;
const limits=s=>Date.parse(s.through)-Date.parse(s.from)<contract.maxCivilDays*dayMillis;
function selection(value){
 const s=record(value,['source','mode','from','through','opening']);
 const o=s&&record(s.opening,['role','unit','claimDigest']);
 return s&&o&&s.source===contract.source&&s.mode===contract.selection&&day(s.from)&&day(s.through)&&s.through>=s.from&&limits(s)&&
  o.role===contract.openingRole&&o.unit==='RUB'&&hash(o.claimDigest)?Object.freeze({...s,opening:Object.freeze(o)}):null;
}
function scope(value){
 const s=record(value,['ownerId','generation','chatId','chatEpoch','dataRevision','accessRevision','erasureRevision','globalRevision','timezone']);
 return s&&owner(s.ownerId)&&[s.generation,s.chatId,s.chatEpoch].every(uuid)&&
  [s.dataRevision,s.accessRevision,s.erasureRevision,s.globalRevision].every(revision)&&zone(s.timezone)?Object.freeze(s):null;
}
function frame(value){
 const f=record(value,['requestId','sourceDigest','basisDigest']);
 return f&&uuid(f.requestId)&&hash(f.sourceDigest)&&hash(f.basisDigest)?Object.freeze(f):null;
}
function runtime(value){
 const r=record(value,['semanticHash','planSchemaHash','registryHash','projection']);
 return r&&[r.semanticHash,r.planSchemaHash,r.registryHash].every(hash)&&r.projection===contract.projection?Object.freeze(r):null;
}
function lifetime(value){
 const l=record(value,['issuedAtUs','expiresAtUs']);
 return l&&instant(l.issuedAtUs)&&instant(l.expiresAtUs)&&
  BigInt(l.expiresAtUs)-BigInt(l.issuedAtUs)===BigInt(contract.lifetimeUs)?Object.freeze(l):null;
}
function manifest(value){
 const m=record(value,['calendarRevision','occurrencesDigest','count']);
 return m&&hash(m.calendarRevision)&&hash(m.occurrencesDigest)&&Number.isSafeInteger(m.count)&&m.count>=1&&m.count<=contract.maxOccurrences?Object.freeze(m):null;
}
function sameBasis(value){
 const s=scope(value.scope),f=frame(value.frame),sourced=selection(value.selection),r=runtime(value.runtime);
 return s&&f&&sourced&&r?{scope:s,frame:f,selection:sourced,runtime:r}:null;
}
function isCurrent(l,now){return instant(now)&&BigInt(l.issuedAtUs)<=BigInt(now)&&BigInt(now)<BigInt(l.expiresAtUs);}

/** Fingerprint the actual calendar provider's complete closed-window output.
 * Do not pass client lists; a valid shape does not prove presence/completeness.
 * This deliberately does NOT re-expand recurrence. */
export function fingerprintProposedSavedPlanWindow(rawSelection,rawWindow){
 const s=selection(rawSelection),w=record(rawWindow,['series','exceptions','occurrences']);
 if(!s||!w)return failure('invalid_scope_or_window');
 const sr=list(w.series,contract.maxSeries),ex=list(w.exceptions,contract.maxExceptions),ev=list(w.occurrences,contract.maxOccurrences);
 if(!sr||!ex||!ev)return failure('incomplete_or_over_limit_window');
 const inside=d=>d>=s.from&&d<=s.through;
 const allSeries=new Map(),allExceptions=new Map(),allOccurrences=new Map(),exceptionParents=new Set();
 for(const raw of sr){
  const x=record(raw,['seriesId','revision','anchorDay','startDay','endDay','cutoffDay','repeat','direction','amountMinor']);
  if(!x||!uuid(x.seriesId)||!revision(x.revision)||!day(x.anchorDay)||!day(x.startDay)||x.anchorDay>x.startDay||!repetition(x.repeat)||
   x.endDay!==null&&(!day(x.endDay)||x.endDay<x.startDay||x.repeat==='once')||
   x.cutoffDay!==null&&(!day(x.cutoffDay)||x.cutoffDay<x.startDay)||!direction(x.direction)||!amount(x.amountMinor)||allSeries.has(x.seriesId))
   return failure('invalid_series_provenance');
  allSeries.set(x.seriesId,x);
 }
 for(const raw of ex){
  const x=record(raw,['seriesId','scheduledDay','effectiveDay','direction','amountMinor']);
  if(!x||!allSeries.has(x.seriesId)||!day(x.scheduledDay))return failure('invalid_exception_provenance');
  const key=identity(x.seriesId,x.scheduledDay);
  const cancelled=x.effectiveDay===null;
  if(allExceptions.has(key)||(cancelled?(x.direction!==null||x.amountMinor!==null):(!day(x.effectiveDay)||!direction(x.direction)||!amount(x.amountMinor)))||
   (!inside(x.scheduledDay)&&(cancelled||!inside(x.effectiveDay))))
   return failure('invalid_exception_provenance');
  allExceptions.set(key,x);exceptionParents.add(x.seriesId);
 }
 for(const x of allSeries.values())if(!(x.startDay<=s.through&&(!x.endDay||x.endDay>=s.from)&&(!x.cutoffDay||x.cutoffDay>s.from))&&
  !exceptionParents.has(x.seriesId))return failure('series_outside_window');
 for(const raw of ev){
  const x=record(raw,['seriesId','seriesRevision','scheduledDay','effectiveDay','origin','direction','amountMinor']);
  if(!x||!day(x.scheduledDay)||!day(x.effectiveDay)||!inside(x.effectiveDay)||!direction(x.direction)||!amount(x.amountMinor)||
   !['base','exception'].includes(x.origin))return failure('invalid_occurrence_provenance');
  const parent=allSeries.get(x.seriesId),key=identity(x.seriesId,x.scheduledDay),override=allExceptions.get(key);
  if(!parent||x.seriesRevision!==parent.revision||allOccurrences.has(key)||
   (x.origin==='exception'?(!override||override.effectiveDay!==x.effectiveDay||override.direction!==x.direction||override.amountMinor!==x.amountMinor):
    (!!override||x.scheduledDay!==x.effectiveDay||x.scheduledDay<parent.startDay||parent.repeat==='once'&&x.scheduledDay!==parent.startDay||
     parent.endDay!==null&&x.scheduledDay>parent.endDay||parent.cutoffDay!==null&&x.scheduledDay>=parent.cutoffDay||
     x.direction!==parent.direction||x.amountMinor!==parent.amountMinor)))return failure('invalid_occurrence_provenance');
  if(BigInt(x.amountMinor)>nativeAmountMax)return failure('occurrence_outside_native_domain');
  allOccurrences.set(key,x);
 }
 for(const [key,x] of allExceptions)if(x.effectiveDay!==null&&inside(x.effectiveDay)&&!allOccurrences.has(key))
  return failure('missing_resolved_override');
 if(!allOccurrences.size)return failure('plan_empty');
 const canonical=rows=>[...rows.entries()].sort(([a],[b])=>ordered(a,b)).map(([,row])=>row);
 const bounds={from:s.from,through:s.through};
 return Object.freeze({status:'fingerprint_only',manifest:Object.freeze({calendarRevision:digest('calendar_revision',
  {...bounds,series:canonical(allSeries),exceptions:canonical(allExceptions)}),
  occurrencesDigest:digest('resolved_occurrences',{...bounds,occurrences:canonical(allOccurrences)}),count:allOccurrences.size}),authorization:'NOT_GRANTED'});
}

/** Structural decode reads a private draft, NOT a signed publication receipt. */
export function decodeSavedPlanSourceDraft(raw){
 const v=record(raw,['version','scope','frame','selection','runtime','lifetime','manifest']);
 if(!v||v.version!==contract.version)return null;
 const basis=sameBasis(v),l=lifetime(v.lifetime),m=manifest(v.manifest);
 return basis&&l&&m?Object.freeze({version:contract.version,...basis,lifetime:l,manifest:m}):null;
}
function currentObservation(raw){
 const v=record(raw,['scope','frame','selection','runtime','snapshot','nowUs','activeHead']);
 const basis=v&&sameBasis(v);
 if(!v||!basis||!instant(v.nowUs))return failure('invalid_current_observation');
 // Active head is observed by the outer existing authorized C10 read. A
 // matching UUID here alone will never become an authentication credential.
 if(v.activeHead!==null&&!uuid(v.activeHead))return failure('invalid_current_observation');
 const w=fingerprintProposedSavedPlanWindow(basis.selection,v.snapshot);
 return w.status==='fingerprint_only'?{status:'observation_only',...basis,manifest:w.manifest,nowUs:v.nowUs,activeHead:v.activeHead}:w;
}
export function prepareSavedPlanSourceDraft(observation){
 const v=currentObservation(observation);
 if(v.status!=='observation_only')return v;
 if(v.activeHead!==null)return failure('fresh_source_required');
 const expiresAtUs=String(BigInt(v.nowUs)+BigInt(contract.lifetimeUs));
 const draft=decodeSavedPlanSourceDraft({version:contract.version,scope:v.scope,frame:v.frame,selection:v.selection,runtime:v.runtime,
  lifetime:{issuedAtUs:v.nowUs,expiresAtUs},manifest:v.manifest});
 return draft?Object.freeze({status:'draft_only',authorization:'NOT_GRANTED',draft,draftDigest:digest('private_carrier_draft',draft)}):failure('invalid_lifetime');
}

/** Internal comparison only. Pass the original digest pinned by the local
 * verified stage (publication) or recovered from an AUTHENTICATED private C10
 * envelope (read), never a checksum taken from the received draft itself.
 * The caller still owns same-transaction scope/session/lease and source proof.
 * Even success is NOT permission to sign, render, replay or disclose output. */
export function preflightSavedPlanSourceDraft(raw,observation,phase,originalCarrierDigest){
 if(!contract.phases.includes(phase))return failure('phase_not_supported');
 const draft=decodeSavedPlanSourceDraft(raw);
 if(!draft)return failure('invalid_draft');
 if(!hash(originalCarrierDigest))return failure('trusted_carrier_pin_required');
 if(originalCarrierDigest!==digest('private_carrier_draft',draft))return failure('draft_pin_changed');
 const v=currentObservation(observation);
 if(v.status!=='observation_only')return v;
 if(!same(draft.scope,v.scope)||!same(draft.runtime,v.runtime))return failure('scope_or_runtime_changed');
 if(!same(draft.frame,v.frame)||!same(draft.selection,v.selection))return failure('source_or_opening_changed');
 if(!isCurrent(draft.lifetime,v.nowUs))return failure('outside_fixed_lifetime');
 if(v.activeHead!==(phase==='publication'?null:draft.frame.requestId))return failure('head_not_current');
 if(!same(draft.manifest,v.manifest))return failure('calendar_changed');
 return Object.freeze({status:'preflight_only',phase,authorization:'NOT_GRANTED',legacyFallback:false});
}
