import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {recognitionProfileChallenge,recognitionProfileClaimForm,profileProbeBody,inspectRecognitionProfileClaims} from '../src/analyzer-recognition-profile-probe.ts';
import {recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {attributePublicProbeBytes,supportedGlossaryProbe,supportedLedgerStyleProbe} from '../src/analyzer-recognition-probe-retention.ts';
import {baseMonthlyCost,tokenCost} from '../../../packages/analyzer/src/cost.ts';
const sha='a'.repeat(64),limit=recognitionWire.bytePolicy.semanticMaxRequestBytes;
function fixture(cap:number=limit,compact=false){
 const form=recognitionProfileClaimForm(sha,cap,compact),templateHash='b'.repeat(64),counterId='synthetic-public-counter';
 const certificate={...form.certificate,primaryProfileId:'synthetic-primary',revision:'synthetic-v1',counterId,templateHash,
  contextLimit:100000,outputLimit:400,p95Ms:800,timeoutMs:8000};
 // Invented ONLY for unit tests. Not a real provider count or certification.
 const samples=form.samples.map((s,i)=>({...s,counterId,templateHash,wireDigest:s.wireDigest??sha,method:i===0?'exact':'certified_upper',inputBound:100+i,monthlyCount:i+1}));
 return {...form,certificate,samples};
}
test('inspection returns the exact one-shot C07 bytes for both projections, without a quote or provider',()=>{
 const m=recognitionProfileChallenge(sha);
 assert.deepEqual(m.samples.map(s=>s.id),['narrow','broad']);
 assert.equal(m.contract.schemaHash,recognitionWire.semanticHash);
 assert.equal(m.status,'OFFLINE_ONLY');assert.equal(m.admission,'BLOCKED');assert.equal(m.paidCalls,0);assert.equal(m.liveProviderContacted,false);
 for(const sample of m.samples){
  const r=profileProbeBody(sample.id,limit,false);assert.equal(r.status,'encoded');if(r.status!=='encoded')throw Error();
  assert.equal(createHash('sha256').update(r.body).digest('hex'),sample.wireDigest);
  assert.equal(Buffer.byteLength(r.body),sample.utf8Bytes);assert.equal('quote' in r,false);
  const body=JSON.parse(r.body);assert.equal(body.n,1);assert.equal(body.model,m.model);
  assert.equal(body.max_completion_tokens,200);assert.deepEqual(body.messages.map((x:{role:string})=>x.role),['system','user']);
  const payload=JSON.parse(body.messages[1].content);assert.deepEqual(payload.context,[]);
  assert.equal(typeof payload.original,'string');assert.ok(payload.registry);
 }
 assert.notEqual(m.samples[0]!.wireDigest,m.samples[1]!.wireDigest);
 assert.ok(m.samples[1]!.utf8Bytes>m.samples[0]!.utf8Bytes);
});
test('receipt comparison reuses certified dispatch arithmetic but never admits or estimates live usage',async()=>{
 const x=fixture(),r=await inspectRecognitionProfileClaims(x,sha);
 assert.equal(r.claimsComparison,'MATCHED_TWO_SAMPLES');assert.equal(r.counterChecks,2);
 assert.equal(r.verifiedLiveUsage,false);assert.equal(r.admission,'BLOCKED');assert.equal(r.paidCalls,0);
 const total=x.samples.reduce((t,s)=>t+tokenCost(x.certificate.price,s.inputBound,r.outputCapForProbe)*BigInt(s.monthlyCount),0n);
 assert.deepEqual(r.declaredMixCeiling,{atoms:total.toString(),atMost100Rub:true});
 assert.equal(r.samples.every(s=>s.status==='MATCHED_PUBLIC_CLAIM'&&!('quote' in s)&&!('body' in s)),true);
 x.samples.forEach(s=>s.monthlyCount=1_000_000);
 const large=await inspectRecognitionProfileClaims(x,sha);assert.ok(BigInt(large.declaredMixCeiling!.atoms)>baseMonthlyCost);assert.equal(large.declaredMixCeiling?.atMost100Rub,false);
 x.samples.forEach(s=>s.monthlyCount=0);assert.equal((await inspectRecognitionProfileClaims(x,sha)).declaredMixCeiling,null);
});
test('changed wire and backend context never produce a complete two-sample budget; too-small byte cap counts nothing',async()=>{
 const x=fixture();x.samples[1]!.wireDigest=x.samples[0]!.wireDigest;
 let r=await inspectRecognitionProfileClaims(x,sha);
 assert.deepEqual(r.samples.map(s=>s.status),['MATCHED_PUBLIC_CLAIM','token_bound_unavailable']);
 assert.equal(r.claimsComparison,'MISMATCH_OR_LIMIT');assert.equal(r.declaredMixCeiling,null);
 const y=fixture();y.samples[1]!.inputBound=y.certificate.contextLimit;
 r=await inspectRecognitionProfileClaims(y,sha);assert.equal(r.samples[1]!.status,'context_limit');assert.equal(r.declaredMixCeiling,null);
 const slow=fixture();slow.certificate.p95Ms=43001;slow.certificate.timeoutMs=50000;
 r=await inspectRecognitionProfileClaims(slow,sha);assert.equal(r.counterChecks,0);assert.deepEqual(r.samples.map(s=>s.status),['time_or_output_limit','time_or_output_limit']);
 const tooSmall=fixture(1,true);r=await inspectRecognitionProfileClaims(tooSmall,sha);
 assert.equal(r.counterChecks,0);assert.deepEqual(r.samples.map(s=>s.status),['request_bytes_limit','request_bytes_limit']);assert.equal(r.declaredMixCeiling,null);
 const broad=recognitionProfileChallenge(sha,98304,false);assert.equal(broad.samples[1]!.status,'request_bytes_limit');
 const tight=recognitionProfileChallenge(sha,180000,true);assert.equal(tight.samples[1]!.status,'ENCODED');assert.equal(tight.samples[1]!.representation,'registry-compact/1');
 const compact=await inspectRecognitionProfileClaims(fixture(180000,true),sha);assert.equal(compact.claimsComparison,'MATCHED_TWO_SAMPLES');
});
test('receipt identity, model, contract, price, shape, release and operator-supplied secrets are rejected closed',async()=>{
 await assert.rejects(inspectRecognitionProfileClaims(recognitionProfileClaimForm(sha),sha),/PUBLIC_PROFILE_CLAIMS_INVALID/);
 const x=fixture(),s=x.samples[0]!,c=x.certificate;
 const rewrites=[{...x,sourceSha256:'c'.repeat(64)}, {...x,apiKey:'never-read'},
  ...[{endpoint:'https://example.invalid'},{model:'other'},{deploymentScope:'production'},{contextLimit:999999},{outputLimit:199},{p95Ms:700000},
  {maxRequestBytes:limit-1},{contract:{...c.contract,promptHash:sha}},{price:{...c.price,inputRubPerMillion:'16'}}].map(p=>({...x,certificate:{...c,...p}})),
  ...[{counterId:'stale'},{templateHash:'c'.repeat(64)},{method:'estimated'},{model:'other'},{inputBound:0},{monthlyCount:-1},{newField:'extra'}].map(p=>({...x,samples:[{...s,...p},x.samples[1]]}))];
 for(const v of rewrites)await assert.rejects(inspectRecognitionProfileClaims(v,sha));
});
test('CLI emits exact bytes without newline, rechecks its actual source identity and redacts malformed inputs',()=>{
 const run=(args:string[],input?:string)=>spawnSync(process.execPath,['--import','tsx','src/analyzer-recognition-profile-probe-main.ts',...args],{encoding:'utf8',input,cwd:new URL('../',import.meta.url),maxBuffer:1_000_000});
 const m=run(['--manifest']);assert.equal(m.status,0);const manifest=JSON.parse(m.stdout);
 const b=run(['--body=broad']);assert.equal(b.status,0);assert.equal(b.stdout.endsWith('\n'),false);
 assert.equal(createHash('sha256').update(b.stdout).digest('hex'),manifest.samples[1].wireDigest);
 const form=run(['--template']);assert.equal(form.status,0);assert.equal(JSON.parse(form.stdout).certificate.templateHash,null);
 const x={...fixture(),sourceSha256:manifest.sourceSha256},ok=run(['--check-stdin'],JSON.stringify(x));
 assert.equal(ok.status,0);assert.equal(JSON.parse(ok.stdout).admission,'BLOCKED');
 x.samples[0]!.wireDigest=sha;const negative=run(['--check-stdin'],JSON.stringify(x));assert.equal(negative.status,2);assert.equal(JSON.parse(negative.stdout).declaredMixCeiling,null);
 const malformed=run(['--check-stdin'],JSON.stringify({apiKey:'MUST_NOT_BE_ECHOED'}));
 assert.equal(malformed.status,2);assert.equal((malformed.stderr+malformed.stdout).includes('MUST_NOT_BE_ECHOED'),false);
});

test('additive wire attribution preserves all original bytes, broad projections and the source-bound narrow glossary lane',()=>{
 const m=recognitionProfileChallenge(sha),n=m.samples[0]!.byteBreakdown!,b=m.samples[1]!.byteBreakdown!;
 for(const p of [n,b])assert.equal(p.fixedEnvelope+p.protocolAndPrompt+p.schemaWithLabel+p.originalBeyondEmpty+p.contextBeyondEmptyArray+p.registryBeyondEmptyObject,p.total);
 assert.equal(n.contextBeyondEmptyArray,0);assert.equal(b.contextBeyondEmptyArray,0);
 assert.equal(n.schemaWithLabel,b.schemaWithLabel);assert.equal(n.protocolAndPrompt,b.protocolAndPrompt);
 assert.ok(b.registryBeyondEmptyObject/b.total>0.90);assert.equal(b.total,m.samples[1]!.utf8Bytes);
 const reduced=recognitionProfileChallenge(sha,180000,true).samples[1]!;
 assert.equal(reduced.representation,'registry-compact/1');
 const rejected=recognitionProfileChallenge(sha,98304,true).samples[1]!;
 assert.equal(rejected.status,'request_bytes_limit');assert.equal(rejected.utf8Bytes,reduced.utf8Bytes);
 const g=supportedGlossaryProbe(98304,false);
 assert.equal(g.status,'SUPPORTED_GLOSSARY_BODY_ONLY');assert.equal(g.admission,'BLOCKED');assert.deepEqual(g.leafCandidates,['family:explanation']);
 assert.equal(g.publicContextItems,1);assert.ok(g.byteBreakdown!.contextBeyondEmptyArray>0);assert.ok(g.byteBreakdown!.total<20000);
 assert.equal(g.byteBreakdown!.schemaWithLabel,b.schemaWithLabel);assert.equal(g.byteBreakdown!.protocolAndPrompt,b.protocolAndPrompt);
 assert.equal(supportedGlossaryProbe(1,true).status,'request_bytes_limit');
 const full=profileProbeBody('narrow',limit,false);if(full.status!=='encoded')throw Error();
 const changed=JSON.parse(full.body);changed.messages[0].content='changed';assert.throws(()=>attributePublicProbeBytes(JSON.stringify(changed)),/PROBE_WIRE_FORMAT_CHANGED/);
});

test('a proved ledger sum plus optional text style has one bounded operation family, without truncating unknown cases',()=>{
 const r=supportedLedgerStyleProbe(98304,false),full=recognitionProfileChallenge(sha);
 assert.equal(r.status,'SUPPORTED_LEDGER_STYLE_BODY_ONLY');assert.equal(r.admission,'BLOCKED');assert.equal(r.paidCalls,0);
 assert.deepEqual(r.leafCandidates,['family:ledger']);assert.equal(r.publicContextItems,1);assert.equal(r.representation,'plain');
 assert.ok(r.byteBreakdown!.contextBeyondEmptyArray>0);assert.ok(r.byteBreakdown!.total<20000);
 for(const key of ['protocolAndPrompt','schemaWithLabel'] as const)assert.equal(r.byteBreakdown![key],full.samples[1]!.byteBreakdown![key]);
 const cap=r.byteBreakdown!.total;assert.equal(supportedLedgerStyleProbe(cap,false).status,r.status);
 assert.equal(supportedLedgerStyleProbe(cap-1,false).status,'request_bytes_limit');
});
