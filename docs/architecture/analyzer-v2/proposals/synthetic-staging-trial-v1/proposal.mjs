import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';

// Offline description only. Not imported by a runtime, not a launch file,
// and never a verifier of signatures, credentials or independent attestations.
export const version='cashneuro-recognition-synthetic-staging-proposal/1';
const maxTrialMs=60*60*1000,maxActors=8;
const hex=(v,n)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$(?![\s\S])/u.test(v);
const sha=v=>hex(v,64),id=v=>hex(v,40);
const clock=v=>Number.isSafeInteger(v)&&v>=0;
const revision=v=>typeof v==='string'&&/^(?:0|[1-9][0-9]{0,18})$(?![\s\S])/u.test(v)&&BigInt(v)<=9223372036854775807n;

function record(value,keys){
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length)return null;
 const fields=[];
 for(const name of keys){
  const d=Object.getOwnPropertyDescriptor(value,name);
  if(!d?.enumerable||!Object.hasOwn(d,'value'))return null;
  fields.push([name,d.value]);
 }
 return Object.fromEntries(fields);
}
function list(value,max){
 if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype)return null;
 const n=Object.getOwnPropertyDescriptor(value,'length')?.value;
 if(!Number.isSafeInteger(n)||n<0||n>max||Reflect.ownKeys(value).length!==n+1)return null;
 const items=[];
 for(let i=0;i<n;i++){
  const d=Object.getOwnPropertyDescriptor(value,String(i));
  if(!d?.enumerable||!Object.hasOwn(d,'value'))return null;
  items.push(d.value);
 }
 return items;
}
function literal(value,expected){const got=record(value,Object.keys(expected));return got&&same(got,expected)?got:null;}
const policy=Object.freeze({environment:'staging',profile:'finance',surface:'dedicated_synthetic_only',
 activation:'explicit_server_permit',ordinaryStartup:'unchanged_disabled',fallback:'none',
 model:'disabled',provider:'absent',providerEgress:'denied',paidCalls:0,financialWrites:'denied'});
const evidence=Object.freeze({staging_runtime_review:'independent_runtime_reviewer',
 synthetic_scope_review:'independent_synthetic_data_reviewer',
 restore_and_rollback:'database_restore_operator',owner_trial_approval:'project_owner'});
const artifactKeys=['revision','tree','publicPackageSha256','connectedManifestSha256','connectedAssetsSha256',
 'runtimeSourceSha256','stagingServiceArtifactSha256','apiBootstrapSha256','runtimeGuardSha256','serviceConfigurationSha256'];
function artifact(value){
 const a=record(value,artifactKeys);
 if(!a||!id(a.revision)||!id(a.tree))return null;
 const hashes=artifactKeys.slice(2).map(name=>a[name]);
 return hashes.every(sha)&&new Set(hashes).size===hashes.length?a:null;
}
function scope(value){
 const x=record(value,['tenant','database','source','actors']);if(!x)return null;
 const tenant=record(x.tenant,['kind','ref']);
 const database=record(x.database,['kind','ref','engine','major','role','forceRls','migrationsTree']);
 const source=record(x.source,['kind','namespaceRef','fixtureManifestSha256','bankAttestation']);
 const raw=list(x.actors,maxActors);
 if(!tenant||tenant.kind!=='dedicated_synthetic_tenant'||!sha(tenant.ref)||
  !database||database.kind!=='dedicated_synthetic_database'||!sha(database.ref)||database.engine!=='postgresql'||
  database.major!==18||database.role!=='finance_api'||database.forceRls!==true||!id(database.migrationsTree)||
  !source||source.kind!=='synthetic_fixture_only'||!sha(source.namespaceRef)||!sha(source.fixtureManifestSha256)||source.bankAttestation!=='not_granted'||!raw?.length)return null;
 const actors=[];
 for(const row of raw){
  const a=record(row,['kind','ref','generationRef','dataRevision','accessEpoch','erasureRevision']);
  if(!a||a.kind!=='verified_synthetic_fixture_owner'||!sha(a.ref)||!sha(a.generationRef)||
   ![a.dataRevision,a.accessEpoch,a.erasureRevision].every(revision)||actors.some(b=>b.ref===a.ref))return null;
  actors.push(a);
 }
 actors.sort((a,b)=>a.ref<b.ref?-1:a.ref>b.ref?1:0);
 const isolatedRefs=[tenant.ref,database.ref,source.namespaceRef,...actors.map(a=>a.ref)];
 return new Set(isolatedRefs).size===isolatedRefs.length?{tenant,database,source,actors}:null;
}
function permit(value){
 const g=record(value,['ref','epoch','source','validFromMs','validUntilMs']);
 return g&&sha(g.ref)&&revision(g.epoch)&&g.source==='external_durable_revocation_store'&&
  clock(g.validFromMs)&&clock(g.validUntilMs)&&g.validUntilMs>g.validFromMs&&g.validUntilMs-g.validFromMs<=maxTrialMs?g:null;
}
function rollback(value){
 const r=record(value,['sequence','databaseRollback','ordinaryRuntimeSha256','planSha256','restoreDrillSha256','erasureBarrierSha256']);
 return r&&r.sequence==='revoke_then_stop_then_default_disabled'&&r.databaseRollback==='no_database_overwrite'&&
  ['ordinaryRuntimeSha256','planSha256','restoreDrillSha256','erasureBarrierSha256'].every(k=>sha(r[k]))&&
  new Set([r.ordinaryRuntimeSha256,r.planSha256,r.restoreDrillSha256,r.erasureBarrierSha256]).size===4?r:null;
}
function proposal(value){
 const p=record(value,['version','artifact','policy','scope','permit','rollback']);
 if(p?.version!==version)return null;
 const a=artifact(p.artifact),b=literal(p.policy,policy),s=scope(p.scope),g=permit(p.permit),r=rollback(p.rollback);
 return a&&b&&s&&g&&r?{version,artifact:a,policy:b,scope:s,permit:g,rollback:r}:null;
}

const bootGate='RECOGNITION_RUNTIME_SELECTION_NOT_AUDITED',restoreGate='POSTGRES_ERASURE_RESTORE_NOT_ATTESTED',
 applicationGate='C04_C10_APPLICATION_CONTRACTS_NOT_ATTESTED';
const invalidIdentityReasons=new Set(['EXACT_CANDIDATE_SHA_NOT_VERIFIED','CANDIDATE_CHECKOUT_NOT_CLEAN','APPROVED_PACKAGE_NOT_PROVIDED',
 'APPROVED_PACKAGE_NOT_READABLE','APPROVED_PACKAGE_HASH_MISMATCH','ACTIVE_CONTRACT_HASH_MISMATCH']);
const blocked=Object.freeze(['STAGING_AUTHORITY_VERIFIER_NOT_IMPLEMENTED','STAGING_RUNTIME_NOT_WIRED','DRAFT_CANNOT_GRANT_OWNER_APPROVAL']);
function operator(preflight,a){
 const q=record(preflight,['version','decision','deploymentAuthorized','deployed','paidCalls','git','package','contractPins','bootPins','legacy','blockers']);
 const git=record(q?.git,['revision','tree','expectedMatch','clean']);
 const pkg=record(q?.package,['approvedSha256','status']);
 const pins=(value,allowOpen)=>{
  const rows=list(value,6);if(rows?.length!==6)return null;
  const names=new Set();let matched=true;
  for(const entry of rows){const row=record(entry,['file','matches']);
   if(!row||typeof row.file!=='string'||row.file.length<1||row.file.length>120||names.has(row.file)||typeof row.matches!=='boolean')return null;
   names.add(row.file);matched&&=row.matches;
  }
  return matched||allowOpen?matched:null;
 };
 const reasons=list(q?.blockers,32),boot=pins(q?.bootPins,true);
 if(!q||q.version!=='cashneuro-recognition-operator-preflight/1'||q.decision!=='BLOCKED'||q.deploymentAuthorized!==false||q.deployed!==false||q.paidCalls!==0||
  !git||git.clean!==true||git.expectedMatch!==true||git.revision!==a.revision||git.tree!==a.tree||
  !pkg||pkg.status!=='match'||pkg.approvedSha256!==a.publicPackageSha256||pins(q.contractPins,false)!==true||boot===null||
  !reasons?.every(r=>typeof r==='string'&&!invalidIdentityReasons.has(r)&&/^[A-Z0-9_]{1,96}$(?![\s\S])/u.test(r))||new Set(reasons).size!==reasons.length)return null;
 // A test-only baseline match is not a review for staging; an explicit
 // mismatch, application gap or unproved restore independently blocks it.
 return [bootGate,applicationGate,restoreGate].filter(r=>r===bootGate&&boot!==true||reasons.includes(r));
}
function compareReferences(raw,binding,nowMs){
 const kinds=Object.keys(evidence),items=list(raw,kinds.length);
 if(!items)return 'REFERENCES_INVALID';
 const seen=new Set(),refs=new Set();let current=true;
 for(const item of items){
  const r=record(item,['kind','authorityClass','evidenceRef','binding','observedAtMs','validUntilMs']);
  if(!r||!kinds.includes(r.kind)||r.authorityClass!==evidence[r.kind]||seen.has(r.kind)||refs.has(r.evidenceRef)||
   !sha(r.evidenceRef)||!sha(r.binding)||!clock(r.observedAtMs)||!clock(r.validUntilMs)||r.validUntilMs<=r.observedAtMs)return 'REFERENCES_INVALID';
  seen.add(r.kind);refs.add(r.evidenceRef);
  current&&=r.binding===binding&&r.observedAtMs<=nowMs&&nowMs<r.validUntilMs;
 }
 return current&&seen.size===kinds.length?'REFERENCES_COMPATIBLE_UNATTESTED':'REFERENCES_INCOMPLETE_OR_STALE';
}
const hash=v=>createHash('sha256').update(JSON.stringify(v),'utf8').digest('hex');
/** References only; a matching hash is not an approval or proof of its source. */
export function syntheticStagingProposalBinding(value){const p=proposal(value);return p?hash(p):null;}

export function inspectSyntheticStagingProposal(value,preflight,current,nowMs){
 const report=(status,gaps=[])=>({version,status,decision:'BLOCKED',trialAuthorized:false,deploymentAuthorized:false,
  runtimeIssued:false,attestationVerified:false,paidCalls:0,ordinaryStartup:'UNCHANGED_DEFAULT_DISABLED',blockers:[...gaps,...blocked]});
 const p=proposal(value);
 if(!p||!clock(nowMs))return report('PROPOSAL_FIELDS_INVALID');
 const open=operator(preflight,p.artifact);
 if(!open)return report('OPERATOR_PREFLIGHT_NOT_CURRENT');
 // The current public operator report already knows these gates are open.
 // Do not let a competing dossier silently override that fact.
 if(open.length)return report('KNOWN_TRIAL_GATES_OPEN',open);
 const a=record(current,['artifact','policy','scope','permit','rollback','references']);
 if(!a)return report('CURRENT_STAGING_FACTS_REQUIRED');
 if(!same(artifact(a.artifact),p.artifact))return report('ARTIFACT_OR_BOOT_CHANGED');
 if(!literal(a.policy,policy))return report('POLICY_CHANGED');
 if(!same(scope(a.scope),p.scope))return report('SYNTHETIC_SCOPE_CHANGED');
 if(!same(rollback(a.rollback),p.rollback))return report('RESTORE_OR_ROLLBACK_CHANGED');
 const g=record(a.permit,['descriptor','status','binding','observedAtMs']);
 const binding=hash(p);
 if(!g||g.status!=='active'||!same(permit(g.descriptor),p.permit)||g.binding!==binding||!clock(g.observedAtMs)||
  g.observedAtMs!==nowMs||!(p.permit.validFromMs<=nowMs&&nowMs<p.permit.validUntilMs))return report('GRANT_INACTIVE_OR_STALE');
 return report(compareReferences(a.references,binding,nowMs));
}
