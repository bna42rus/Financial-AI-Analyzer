import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {recognitionOperatorReport} from '../../../../../scripts/check-recognition-release-preflight.mjs';
import {inspectSyntheticStagingProposal,syntheticStagingProposalBinding,version} from './proposal.mjs';

const now=1_800_000_000_000;
const h=name=>createHash('sha256').update('synthetic-staging-proposal-fixture/'+name).digest('hex');
const gitId=name=>h(name).slice(0,40);
const approved='e5f68ef0ed1c51155596038478a75ebdefc388e131c2d54a121174f74caa964d';
const gate={boot:'RECOGNITION_RUNTIME_SELECTION_NOT_AUDITED',restore:'POSTGRES_ERASURE_RESTORE_NOT_ATTESTED',application:'C04_C10_APPLICATION_CONTRACTS_NOT_ATTESTED'};
const boot=['main','server','analyzer-next-config','analyzer-recognition-local-composition','analyzer-recognition-local-policy','analyzer-recognition-deterministic-runtime'].map(k=>'apps/api/src/'+k+'.ts');
const contract=['implementation-manifest.json','registry-v11.json','model-prompt-v11.md','semantic.schema.json','plan.schema.json','request-byte-policy.json'];
function observedOperator(bootReviewed){
 return recognitionOperatorReport({expectedSha:gitId('commit'),head:gitId('commit'),tree:gitId('tree'),clean:true,packageStatus:'match',
  bootPins:boot.map((file,i)=>({file,matches:bootReviewed||i!==1})),contractPins:contract.map(file=>({file,matches:true}))});
}
function syntheticFutureFixture(){
 const value={version,artifact:{revision:gitId('commit'),tree:gitId('tree'),publicPackageSha256:approved,
  connectedManifestSha256:h('r11 manifest'),connectedAssetsSha256:h('r11 assets'),runtimeSourceSha256:h('runtime source'),
  stagingServiceArtifactSha256:h('staging service'),apiBootstrapSha256:h('actual boot'),runtimeGuardSha256:h('active guard'),serviceConfigurationSha256:h('config')},
 policy:{environment:'staging',profile:'finance',surface:'dedicated_synthetic_only',activation:'explicit_server_permit',
  ordinaryStartup:'unchanged_disabled',fallback:'none',model:'disabled',provider:'absent',providerEgress:'denied',paidCalls:0,financialWrites:'denied'},
 scope:{tenant:{kind:'dedicated_synthetic_tenant',ref:h('tenant')},database:{kind:'dedicated_synthetic_database',ref:h('db'),
  engine:'postgresql',major:18,role:'finance_api',forceRls:true,migrationsTree:gitId('migrations')},
  source:{kind:'synthetic_fixture_only',namespaceRef:h('source'),fixtureManifestSha256:h('fixture'),bankAttestation:'not_granted'},
  actors:[{kind:'verified_synthetic_fixture_owner',ref:h('actor'),generationRef:h('generation'),dataRevision:'7',accessEpoch:'3',erasureRevision:'6'}]},
 permit:{ref:h('explicit owner permit'),epoch:'5',source:'external_durable_revocation_store',validFromMs:now-1000,validUntilMs:now+60_000},
 rollback:{sequence:'revoke_then_stop_then_default_disabled',databaseRollback:'no_database_overwrite',ordinaryRuntimeSha256:h('ordinary runtime'),
  planSha256:h('rollback procedure'),restoreDrillSha256:h('restore witness'),erasureBarrierSha256:h('external erasure boundary')}};
 const preflight=observedOperator(true);
 // This branch is an invented future coherent description, not a way to
 // remove the known gates in the actual operator's output or admit a site.
 preflight.blockers=preflight.blockers.filter(k=>k!==gate.application&&k!==gate.restore);
 const binding=syntheticStagingProposalBinding(value);assert.ok(binding);
 const current=structuredClone(value);delete current.version;
 current.permit={descriptor:current.permit,status:'active',binding,observedAtMs:now};
 current.references=[['staging_runtime_review','independent_runtime_reviewer'],
  ['synthetic_scope_review','independent_synthetic_data_reviewer'],['restore_and_rollback','database_restore_operator'],['owner_trial_approval','project_owner']
 ].map(([kind,authorityClass])=>({kind,authorityClass,evidenceRef:h(kind),binding,observedAtMs:now-100,validUntilMs:now+1000}));
 return {value,preflight,current};
}
const examine=(f,at=now)=>inspectSyntheticStagingProposal(f.value,f.preflight,f.current,at);
function blocked(r,status){
 assert.equal(r.status,status);assert.equal(r.decision,'BLOCKED');assert.equal(r.trialAuthorized,false);
 assert.equal(r.deploymentAuthorized,false);assert.equal(r.runtimeIssued,false);assert.equal(r.attestationVerified,false);
 assert.equal(r.paidCalls,0);assert.equal(r.ordinaryStartup,'UNCHANGED_DEFAULT_DISABLED');
 assert.ok(r.blockers.includes('STAGING_AUTHORITY_VERIFIER_NOT_IMPLEMENTED'));
}

test('current real operator report retains open application, boot and restore gates even with complete claimed references',()=>{
 const f=syntheticFutureFixture();f.preflight=observedOperator(false);
 const result=examine(f);blocked(result,'KNOWN_TRIAL_GATES_OPEN');
 for(const name of Object.values(gate))assert.ok(result.blockers.includes(name));
 const bootOnly=syntheticFutureFixture();bootOnly.preflight.bootPins[2].matches=false;
 blocked(examine(bootOnly),'KNOWN_TRIAL_GATES_OPEN');
});

test('even hypothetical coherent independent references grant nothing, return no private identifiers and do not conflate formal public tests with draft scope',()=>{
 const f=syntheticFutureFixture(),r=examine(f);blocked(r,'REFERENCES_COMPATIBLE_UNATTESTED');
 assert.ok(f.preflight.blockers.includes('INDEPENDENT_10B_NOT_ATTESTED'));
 for(const undisclosed of [f.value.scope.tenant.ref,f.value.scope.database.ref,f.value.scope.actors[0].ref,f.value.permit.ref,
  f.value.artifact.serviceConfigurationSha256,f.current.references[0].evidenceRef])assert.ok(!JSON.stringify(r).includes(undisclosed));
 f.value=undefined;blocked(examine(f),'PROPOSAL_FIELDS_INVALID');
 const withoutCurrent=syntheticFutureFixture();withoutCurrent.current=undefined;
 blocked(examine(withoutCurrent),'CURRENT_STAGING_FACTS_REQUIRED');
});

test('CLI/header/env activation hints, credentials, getters and known old operational format are not recognized',()=>{
 const mutations=[p=>p.enabled=true,p=>p.version='cashneuro-recognition-operational-draft/1',
  p=>p.policy.analyzerNextAll=true,p=>p.policy.provider='live',p=>p.policy.paidCalls=1,
  p=>p.policy.environment='production',p=>p.policy.fallback='legacy',p=>p.scope.database.dsn='secret-value',
  p=>p.scope.actors[0].credential='secret-value',p=>p.artifact.apiBootstrapSha256='a'.repeat(63)+'\n',
  p=>p.artifact.stagingServiceArtifactSha256=p.artifact.connectedManifestSha256];
 for(const tamper of mutations){const f=syntheticFutureFixture();tamper(f.value);const r=examine(f);blocked(r,'PROPOSAL_FIELDS_INVALID');assert.ok(!JSON.stringify(r).includes('secret-value'));}
 const f=syntheticFutureFixture();let invoked=0;
 Object.defineProperty(f.value.scope.database,'ref',{get(){invoked++;return h('db');}});
 blocked(examine(f),'PROPOSAL_FIELDS_INVALID');assert.equal(invoked,0);
 const current=syntheticFutureFixture();current.current.policy.providerEgress='allowed';blocked(examine(current),'POLICY_CHANGED');
});

test('separately measured artifact, bootstrap, config, candidate identity and active pins cannot be borrowed',()=>{
 for(const key of ['connectedManifestSha256','connectedAssetsSha256','runtimeSourceSha256','stagingServiceArtifactSha256',
  'apiBootstrapSha256','runtimeGuardSha256','serviceConfigurationSha256']){
  const f=syntheticFutureFixture();f.current.artifact[key]=h('different '+key);blocked(examine(f),'ARTIFACT_OR_BOOT_CHANGED');
 }
 for(const attack of [q=>q.git.clean=false,q=>q.git.tree=gitId('different tree'),q=>q.package.status='mismatch',
  q=>q.contractPins[0].matches=false,q=>q.blockers.push('APPROVED_PACKAGE_HASH_MISMATCH'),q=>q.deploymentAuthorized=true]){
  const f=syntheticFutureFixture();attack(f.preflight);blocked(examine(f),'OPERATOR_PREFLIGHT_NOT_CURRENT');
 }
});

test('complete measured synthetic actor inventory and live database/source are exact and isolated',()=>{
 for(const change of [s=>s.actors.push({...s.actors[0],ref:h('other'),kind:'regular_account'}),s=>s.actors=[],
  s=>s.actors.push({...s.actors[0],ref:h('unexpected synthetic actor')}),s=>s.actors[0].generationRef=h('next generation'),
  s=>s.actors[0].dataRevision='8',s=>s.actors[0].accessEpoch='4',s=>s.actors[0].erasureRevision='7',s=>s.tenant.ref=h('other tenant'),
  s=>s.database.kind='shared_database',s=>s.database.role='database_owner',s=>s.database.forceRls=false,s=>s.database.ref=h('alternate db'),
  s=>s.database.migrationsTree=gitId('different migrations'),s=>s.source.fixtureManifestSha256=h('alternate data'),s=>s.source.bankAttestation='verified']){
  const f=syntheticFutureFixture();change(f.current.scope);blocked(examine(f),'SYNTHETIC_SCOPE_CHANGED');
 }
 const wrong=syntheticFutureFixture();wrong.value.scope.actors[0].dataRevision='9223372036854775808';
 blocked(examine(wrong),'PROPOSAL_FIELDS_INVALID');
});

test('a durable current permit cannot be substituted, re-used after withdrawal, or replayed at its exclusive end',()=>{
 for(const change of [g=>g.status='revoked',g=>g.binding=h('another dossier'),g=>g.descriptor.epoch='6',
  g=>g.descriptor.source='same_finance_database',g=>g.descriptor.ref=h('another permit'),g=>g.observedAtMs=now-1,g=>g.observedAtMs=now+1]){
  const f=syntheticFutureFixture();change(f.current.permit);blocked(examine(f),'GRANT_INACTIVE_OR_STALE');
 }
 const expired=syntheticFutureFixture();const end=expired.value.permit.validUntilMs;
 expired.current.permit.observedAtMs=end;blocked(examine(expired,end),'GRANT_INACTIVE_OR_STALE');
 const long=syntheticFutureFixture();long.value.permit.validUntilMs=now+3_600_000;blocked(examine(long),'PROPOSAL_FIELDS_INVALID');
});

test('restore, revoke-before-rollback and independent references cannot be replaced by old or shared observations',()=>{
 for(const change of [r=>r.sequence='restart_then_revoke',r=>r.databaseRollback='restore_old_database',
  r=>r.restoreDrillSha256=h('post-restart only'),r=>r.erasureBarrierSha256=h('stale fence')]){
  const f=syntheticFutureFixture();change(f.current.rollback);blocked(examine(f),'RESTORE_OR_ROLLBACK_CHANGED');
 }
 for(const change of [rows=>rows.pop(),rows=>rows[0].validUntilMs=now,rows=>rows[0].observedAtMs=now+1,rows=>rows[0].binding=h('other scope')]){
  const f=syntheticFutureFixture();change(f.current.references);blocked(examine(f),'REFERENCES_INCOMPLETE_OR_STALE');
 }
 for(const change of [rows=>rows[1].evidenceRef=rows[0].evidenceRef,rows=>rows[0].authorityClass='project_owner',rows=>rows[1].kind=rows[0].kind]){
  const f=syntheticFutureFixture();change(f.current.references);blocked(examine(f),'REFERENCES_INVALID');
 }
});

test('public startup and deployed server do not import the dormant proposal',async()=>{
 for(const path of ['main.ts','server.ts','analyzer-recognition-deterministic-runtime.ts']){
  const source=await readFile(new URL('../../../../../apps/api/src/'+path,import.meta.url),'utf8');
  assert.doesNotMatch(source,/synthetic-staging-trial-v1|cashneuro-recognition-synthetic-staging-proposal|inspectSyntheticStagingProposal/u);
 }
});
