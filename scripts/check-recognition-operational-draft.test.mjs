import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectOperationalDraft as inspect,recognitionOperationalDraftTemplate as template} from './check-recognition-operational-draft.mjs';
import {historicalSources,withDisposableCheckout} from './recognition-test-fixtures/reviewed-boot.mjs';
import {inspectRecognitionCandidate} from './check-recognition-release-preflight.mjs';

const oid='a'.repeat(40),tree='b'.repeat(40),pkg='c'.repeat(64),now=1000;
// The draft examples require reviewed source. A new working tree cannot
// silently supply this evidence just because the test is run inside it.
const {bootPins,contractPins}=await withDisposableCheckout(await historicalSources(),async({preflight})=>preflight());
const livePins=await inspectRecognitionCandidate({});
const candidate={git:{revision:oid,tree,expectedMatch:true,clean:true},package:{approvedSha256:pkg,status:'match'},bootPins,contractPins};
const draft=()=>{
 const x=template(candidate);
 x.configuration.providerProfileSha256='1'.repeat(64);
 x.configuration.operationalPolicySha256='2'.repeat(64);
 x.evidence=[];
 return x;
};
const complete=()=>{
 const x=draft(),{binding}=inspect(x,candidate,now);
 x.evidence=template(candidate).evidence.map((r,i)=>({...r,binding,statementSha256:String(i+1).repeat(64),observedAtMs:now,validUntilMs:now+1}));
 return x;
};
const locked=x=>{
 assert.equal(x.decision,'BLOCKED');assert.equal(x.ordinaryStartup,'UNCHANGED_DEFAULT_DISABLED');assert.equal(x.deploymentAuthorized,false);
 assert.equal(x.runtimeIssued,false);assert.equal(x.paidCalls,0);assert.equal(x.privateCorpusAccessed,false);assert.equal(x.attestationVerified,false);
};
test('current source with unreviewed changes cannot issue even the offline draft',()=>{
 const measured={...candidate,bootPins:livePins.bootPins,contractPins:livePins.contractPins};
 assert.equal(measured.bootPins.find(p=>p.file==='apps/api/src/server.ts').matches,false);
 assert.equal(measured.bootPins.find(p=>p.file==='apps/api/src/analyzer-recognition-application-startup.ts').matches,false);
 assert.equal(template(measured),null);
 assert.equal(inspect(draft(),measured,now).draftStatus,'CANDIDATE_NOT_LOCALLY_PINNED');
});

test('missing draft never makes a boot decision; exact pinned checkout is mandatory even for a draft',()=>{
 const x=draft(),empty=inspect(undefined,candidate,now);locked(empty);assert.equal(empty.draftStatus,'NO_DRAFT');
 for(const current of [{...candidate,git:{...candidate.git,clean:false}},{...candidate,git:{...candidate.git,expectedMatch:false}},
  {...candidate,package:{...candidate.package,status:'mismatch'}},{...candidate,bootPins:bootPins.slice(1)},
  {...candidate,bootPins:[{file:'unknown.ts',matches:true},...bootPins.slice(1)]},
  {...candidate,contractPins:[contractPins[0],...contractPins.slice(0,-1)]}]){
  assert.equal(template(current),null);
  const r=inspect(x,current,now);assert.equal(r.draftStatus,'CANDIDATE_NOT_LOCALLY_PINNED');locked(r);
 }
 for(const change of [{revision:tree},{tree:oid},{packageSha256:'0'.repeat(64)}]){
  assert.equal(inspect({...x,release:{...x.release,...change}},candidate,now).draftStatus,'RELEASE_IDENTITY_MISMATCH');
 }
});
test('checkout cannot borrow profile/roles from legacy, another mode, real household data or sent approval flags',()=>{
 const x=draft();
 for(const change of [{profile:'control'},{environment:'production'},{mode:'local-deterministic'},{sourcePolicy:'live_bank_statements'},
  {lanes:['ledger_all']},{lanes:[x.configuration.lanes[0],x.configuration.lanes[0]]},{lanes:[]},{modelCount:2},{fallback:'backup-model'},
  {maxMonthlyRub:'101'},{providerProfileSha256:'old'},{operationalPolicySha256:null}]){
  const r=inspect({...x,configuration:{...x.configuration,...change}},candidate,now);
  assert.equal(r.draftStatus,'CONFIGURATION_INCOMPATIBLE');locked(r);
 }
 const malformed=inspect({...x,ownerApproved:true},candidate,now);assert.equal(malformed.draftStatus,'DRAFT_FIELDS_INVALID');locked(malformed);
 let invoked=false;
 const lanes=['public_glossary_term'];Object.defineProperty(lanes,'0',{enumerable:true,get(){invoked=true;throw Error();}});
 assert.equal(inspect({...x,configuration:{...x.configuration,lanes}},candidate,now).draftStatus,'CONFIGURATION_INCOMPATIBLE');assert.equal(invoked,false);
});
test('full well-formed fixed-target references are still not attested or enabled',()=>{
 const x=complete(),r=inspect(x,candidate,now);
 assert.equal(r.draftStatus,'REFERENCES_COMPATIBLE_UNATTESTED');assert.deepEqual(r.issues,[]);locked(r);
 assert.equal(inspect({...x,configuration:{...x.configuration,lanes:[...x.configuration.lanes].reverse()}},candidate,now).binding,r.binding);
 const publicOnly=inspect({...x,evidence:x.evidence.filter(e=>e.kind!=='independent_10b')},candidate,now);
 assert.deepEqual(publicOnly.issues,[{kind:'independent_10b',reason:'MISSING'}]);locked(publicOnly);
 assert.doesNotMatch(JSON.stringify(r),new RegExp(x.evidence[0].statementSha256));
});
test('different config/profile or copied evidence, stale, future and wrongly sourced evidence cannot qualify',()=>{
 const x=complete();
 for(const change of [{providerProfileSha256:'e'.repeat(64)},{operationalPolicySha256:'e'.repeat(64)},{lanes:[x.configuration.lanes[0]]}]){
  const r=inspect({...x,configuration:{...x.configuration,...change}},candidate,now);
  assert.ok(r.issues.every(i=>i.reason==='TARGET_MISMATCH'));assert.equal(r.issues.length,8);locked(r);
 }
 for(const t of [now-1,now+1]){
  const r=inspect(x,candidate,t);assert.equal(r.draftStatus,'REFERENCE_INCOMPLETE_OR_STALE');
  assert.ok(r.issues.every(i=>i.reason==='OUTSIDE_VALIDITY_WINDOW'));locked(r);
 }
 for(const changes of [{authorityClass:'project_owner'},{statementSha256:x.evidence[1].statementSha256},{apiKey:'MUST_NOT_LOG'},
   {kind:x.evidence[1].kind,authorityClass:x.evidence[1].authorityClass},{observedAtMs:now+1}]){
  const r=inspect({...x,evidence:[{...x.evidence[0],...changes},...x.evidence.slice(1)]},candidate,now);
  assert.equal(r.draftStatus,'EVIDENCE_FIELDS_INVALID');locked(r);assert.doesNotMatch(JSON.stringify(r),/MUST_NOT_LOG/);
 }
});
test('CLI stays blocked with absent local proof and does not echo invalid options or untrusted stdin',()=>{
 const script=fileURLToPath(new URL('./check-recognition-operational-draft.mjs',import.meta.url));
 const invalid=spawnSync(process.execPath,[script,'--enroll','NEVER_LOG'],{encoding:'utf8'});
 assert.equal(invalid.status,2);locked(JSON.parse(invalid.stderr));assert.doesNotMatch(invalid.stderr,/NEVER_LOG/);
 const input='{"unsafeSecret":"DO_NOT_ECHO"';
 const broken=spawnSync(process.execPath,[script,'--check-stdin','--sha',oid,'--package','unset-archive'],{input,encoding:'utf8'});
 assert.equal(broken.status,2);locked(JSON.parse(broken.stderr));assert.doesNotMatch(broken.stderr,/DO_NOT_ECHO/);
});
