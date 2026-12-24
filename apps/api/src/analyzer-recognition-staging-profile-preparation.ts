/** Quarantined staged CONFIGURATION preflight. There is intentionally no
 * bootstrap, HTTP flag, model call, source read, install or C10 write here.
 * A preflight digest cannot be used as an active release / replay grant. */
import type {Pool} from 'pg';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {readRecognitionStagingApplicationOwner,type RecognitionStagingApplicationRuntime} from './analyzer-recognition-staging-application-runtime.ts';
import {verifyStagingPreparationEnvelope} from './analyzer-recognition-staging-release.ts';
import {proposalRegistryInventory,registryProposalSelection} from './analyzer-recognition-proposal-registry.ts';
import {pinnedConsumersDigest,syntheticConsumersDigest,syntheticConsumerCases} from './analyzer-recognition-exact-output-registry.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionSlotLayout} from './analyzer-recognition-slots.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionDigest,freezeRecognitionValue,type JsonObject} from './analyzer-recognition-wire.ts';
import {stagedPreparationVersion,stagedProfileSpecs,type StageProfileSpec} from './analyzer-recognition-staging-profile-policy.ts';
export {stagedPreparationVersion,stagedProfileSpecs} from './analyzer-recognition-staging-profile-policy.ts';
type Feature=keyof typeof stagedProfileSpecs;
type Signed=Readonly<{payload:string;signature:string}>;
/** Trusted operator-supplied CURRENT publication, not stored historical rows.
 * Removing/replacing it closes existing and freshly created preparations.
 * Never bind this callback to a saved request, previous envelope or HTTP DTO. */
type Current=()=>Signed|null;
type Handle=Readonly<{phase:'configuration_verified_not_active';profile:StageProfileSpec['profile'];namespace:string}>;
type Entry={runtime:RecognitionStagingApplicationRuntime;pool:Pool;owner:string;feature:Feature;current:Current;approvedDigest:string};
const held=new WeakMap<Handle,Entry>();
const denied=():never=>{throw new TypeError('ANALYZER_STAGING_PROFILE_PREPARATION_DENIED');};
function read(e:Entry){
 try{
  if(!Object.hasOwn(stagedProfileSpecs,e.feature)||(e.feature==='proposal'?!proposalRegistryInventory().pinned:syntheticConsumersDigest!==pinnedConsumersDigest))return null;
  const owner=readRecognitionStagingApplicationOwner(e.runtime,e.pool,e.owner);if(!owner)return null;
  const signed=e.current();if(!signed)return null;const {payload,signature}=signed;
  const policy=stagedProfileSpecs[e.feature],digest=verifyStagingPreparationEnvelope(owner.pin,payload,signature,e.owner,e.feature);
  if(!digest||e.approvedDigest&&e.approvedDigest!==digest)return null;
  return {digest,policy,namespace:recognitionDigest({version:stagedPreparationVersion,phase:'non_serving',release:owner.pin.binding,
   owner:e.owner,profile:policy.profile,registry:policy.registry,approval:digest})};
 }catch{return null;}
}
export function prepareStagingProfile(runtime:RecognitionStagingApplicationRuntime,pool:Pool,owner:string,feature:Feature,current:Current){
 const e={runtime,pool,owner,feature,current,approvedDigest:''},x=read(e);if(!x)return denied();
 const h=Object.freeze({phase:'configuration_verified_not_active' as const,profile:x.policy.profile,namespace:x.namespace});
 held.set(h,{...e,approvedDigest:x.digest});return h;
}
export function readPreparedStagingProfile(h:Handle,runtime:RecognitionStagingApplicationRuntime,pool:Pool,owner:string){
 const e=held.get(h);if(!e||e.runtime!==runtime||e.pool!==pool||e.owner!==owner)return null;
 const x=read(e);if(!x||x.namespace!==h.namespace){held.delete(h);return null;}
 return Object.freeze({phase:h.phase,profile:h.profile,namespace:h.namespace,canDispatch:false,canExecute:false,canPublish:false,canReplay:false} as const);
}
export function retireStagingProfilePreparation(h:Handle){held.delete(h);}
/** An INSPECTABLE candidate representation, not a C07 prompt/certificate.
 * Include only public identifiers already in the pinned catalogue; no surface
 * strings, values, names, original, offsets, hashes of input, context or IDs.
 * If the shape isn't adequate, stay closed rather than forwarding raw text. */
export function previewMinimizedStagingProposal(h:Handle,runtime:RecognitionStagingApplicationRuntime,pool:Pool,s:RecognitionExtractionSource,basis:JsonObject,b:RecognitionWorkBudget){
 const e=held.get(h);if(!e||e.feature!=='proposal'||basis.ownerId!==e.owner||!readPreparedStagingProfile(h,runtime,pool,e.owner))return null;
 const choice=registryProposalSelection(s,basis,b);if(!choice||choice.owners.length>27)return null;
 const roles=new Set(choice.owners.flatMap(owner=>recognitionSlotLayout(recognitionNativeCalculator(owner)!.input).map(x=>x.key)));
 const present=new Set<string>(),units=new Set<string>(),publicUnits=new Set(['RUB','money_per_month','percent','percent_per_year','month','day','count']);
 for(const x of s.evidence.lexical){b.tick();if(x.quoted||x.kind==='entity')return null;
  if(x.kind==='parameter'&&roles.has(x.key))present.add(x.key);if(x.kind==='unit'&&publicUnits.has(x.key))units.add(x.key);}
 if(!present.size||present.size>24||!units.size)return null;
 return freezeRecognitionValue({version:'cashneuro-minimized-role-shape/1',candidates:[...choice.candidates],roles:[...present].sort(),units:[...units].sort()});
}

/** Catalogue inspection only. Never converts displayed amounts, verifies a
 * user's graph, or hands out a C09 source, even for an admissible pair. */
export function previewPreparedRefCompatibility(h:Handle,runtime:RecognitionStagingApplicationRuntime,pool:Pool,owner:string,
 output:string,consumer:string,role:string,unit:string){
 const e=held.get(h);if(!e||e.feature!=='reference'||!readPreparedStagingProfile(h,runtime,pool,owner))return null;
 const matches=syntheticConsumerCases.filter(x=>x.p.output===output&&x.d.owner===consumer&&x.d.key===role&&x.d.unit===unit);
 return matches.length===1?Object.freeze({output,consumer,role,unit,canMaterialize:false} as const):null;
}
