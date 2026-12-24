/** No boot/env/HTTP activation. The trusted operator must explicitly supply
 * BOTH current signed operator publications. A saved approval never serves as
 * its own revocation oracle, and renewal does not migrate historical receipts. */
import type {Pool} from 'pg';
import {readRecognitionStagingApplicationOwner,type RecognitionStagingApplicationRuntime} from './analyzer-recognition-staging-application-runtime.ts';
import {readPreparedStagingProfile,type prepareStagingProfile} from './analyzer-recognition-staging-profile-preparation.ts';
import {readStagingExactServingApproval} from './analyzer-recognition-staging-release.ts';
import {pinnedConsumersDigest,syntheticConsumersDigest,syntheticConsumersPurpose} from './analyzer-recognition-exact-output-registry.ts';
import type {SyntheticExactRefGrant} from './analyzer-recognition-deterministic-runtime.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
export const stagedExactServingVersion='cashneuro-staging-current-exact-terminal-ref/1' as const;
type Prepared=ReturnType<typeof prepareStagingProfile>;
type Current=()=>Readonly<{payload:string;signature:string}>|null;
type Binding=Readonly<{deterministicRecognition:typeof stagedExactServingVersion;releaseBinding:string;archiveProfile:string;ownerId:string;
 preparationNamespace:string;registry:string;approvalDigest:string}>;
export type StagedExactBinding=Binding;
type Live={runtime:RecognitionStagingApplicationRuntime;pool:Pool;owner:string;prep:Prepared;current:Current;
 binding:Binding;grant:SyntheticExactRefGrant};
const installed=new WeakMap<RecognitionStagingApplicationRuntime,Live>(),grants=new WeakMap<object,Live>(),bindings=new WeakMap<object,Live>();
const deny=()=>new TypeError('ANALYZER_STAGING_EXACT_SERVING_DENIED');
function inspect(runtime:RecognitionStagingApplicationRuntime,pool:Pool,owner:string,prep:Prepared,current:Current){
 try{
  const p=readPreparedStagingProfile(prep,runtime,pool,owner),s=readRecognitionStagingApplicationOwner(runtime,pool,owner),approval=current();
  if(!s||!p||p.profile!=='typed_exact_ref_v2'||p.canPublish||!approval||syntheticConsumersDigest!==pinnedConsumersDigest)return null;
  const {payload,signature}=approval,digest=readStagingExactServingApproval(s.pin,payload,signature,owner,p.namespace);
  return digest?Object.freeze({deterministicRecognition:stagedExactServingVersion,releaseBinding:s.pin.binding,archiveProfile:runtime.binding.archiveProfile,
   ownerId:owner,preparationNamespace:p.namespace,registry:pinnedConsumersDigest,approvalDigest:digest}):null;
 }catch{return null;}
}
export function installStagedExactWriter(runtime:RecognitionStagingApplicationRuntime,pool:Pool,owner:string,prep:Prepared,current:Current){
 const binding=inspect(runtime,pool,owner,prep,current);if(!binding||installed.has(runtime))throw deny();
 const grant=Object.freeze({ownerId:owner,scope:recognitionDigest(binding),purpose:syntheticConsumersPurpose});
 const entry={runtime,pool,owner,prep,current,binding,grant};installed.set(runtime,entry);grants.set(grant,entry);bindings.set(binding,entry);
}
export function retireStagedExactWriter(runtime:RecognitionStagingApplicationRuntime){const x=installed.get(runtime);if(x){
 installed.delete(runtime);grants.delete(x.grant);bindings.delete(x.binding);}}
export function readStagedExactWriter(runtime:RecognitionStagingApplicationRuntime,pool:Pool,owner:string){
 const e=installed.get(runtime);if(!e||e.pool!==pool||e.owner!==owner)return null;
 const x=inspect(runtime,pool,owner,e.prep,e.current);
 if(!x||x.approvalDigest!==e.binding.approvalDigest||x.releaseBinding!==e.binding.releaseBinding||x.preparationNamespace!==e.binding.preparationNamespace){retireStagedExactWriter(runtime);return null;}
 return Object.freeze({binding:e.binding,grant:e.grant});
}
export function currentStagedExactGrant(g:object|undefined,owner:unknown){
 const e=g&&grants.get(g);return !!e&&e.owner===owner&&readStagedExactWriter(e.runtime,e.pool,e.owner)?.grant===g;
}
export function currentStagedExactBinding(binding:object,owner:string){
 const e=bindings.get(binding);return !!e&&e.owner===owner&&readStagedExactWriter(e.runtime,e.pool,owner)?.binding===binding;
}

// Additional branch-specific read fence; common stored-receipt authentication
// still checks MAC, id, basis/revision, active head and physical graph receipt.
export function validStagedExactDisplay(v:unknown){
 const o=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
 if(!o(v)||!o(v.answer)||!o(v.result))return false;
 const a=v.answer,r=v.result;
 return r.status==='ok'&&r.understandingCalls===0&&typeof r.planDigest==='string'&&/^[a-f0-9]{64}$/u.test(r.planDigest)&&
  a.mode==='deterministic'&&!a.calculation&&!a.proposal&&o(a.report)&&Array.isArray(a.report.sections)&&a.report.sections.length===2&&
  a.report.sections.every((s,i)=>o(s)&&s.index===i+1&&o(s.calculation)&&typeof s.calculation.kind==='string'&&!s.error&&!s.answer);
}
