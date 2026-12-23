import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {generateKeyPairSync,sign,type KeyObject} from 'node:crypto';
import {inspectRecognitionStagingBootstrapDocuments,prepareRecognitionStagingBootstrapRuntime,retireRecognitionStagingBootstrap,rootRecognitionTrustPath,type StagingRecognitionBootstrap} from '../src/analyzer-recognition-staging-bootstrap.ts';
import {recognitionStagingReleaseVersion,releaseContractPins} from '../src/analyzer-recognition-staging-release.ts';
import {recognitionContract} from '../src/analyzer-recognition-dispatch.ts';
import {recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {completionEndpoints} from '../src/benchmark-transport.ts';
import {nativeSharedMonthlyAiCostVersion} from '../src/analyzer-native-shared-monthly-cost.ts';
import type {Config} from '../src/types.ts';
const at=Date.parse('2026-12-23T12:00:00.000Z'),start=new Date(at-1_000).toISOString(),end=new Date(at+3600_000).toISOString();
const signKeys=generateKeyPairSync('ed25519'),buildKeys=generateKeyPairSync('ed25519'),wrong=generateKeyPairSync('ed25519');
const spki=(key:KeyObject)=>key.export({format:'der',type:'spki'}).toString('hex');
const trust={version:'cashneuro-recognition-staging-root-trust/1',permitPublicKeySpki:spki(signKeys.publicKey),artifactPublicKeySpki:spki(buildKeys.publicKey)};
const artifact={revision:'a'.repeat(40),tree:'b'.repeat(40),sourceSha256:'c'.repeat(64)},actual={sourceSha256:artifact.sourceSha256,files:321,paidCalls:0};
const attested={version:'cashneuro-recognition-staging-artifact-attestation/1',realm:'staging/finance',artifact,runtimeManifestFiles:actual.files,issuedAt:start,expiresAt:end};
const price={version:'local-synthetic-launch-fixture',currency:'RUB',inputRubPerMillion:'15.86',outputRubPerMillion:'61'} as const;
const cost={projectId:'staging/bootstrap-fixture',projectPeriodStart:start,projectPeriodEnd:end,projectLimitRub:'9',sharedCustomerMonthlyCost:nativeSharedMonthlyAiCostVersion,price};
const owner={id:'stage-bootstrap-fixture',email:'fixture@example.test'};
const permit={version:recognitionStagingReleaseVersion,realm:'staging/finance',database:'finance_staging',apiOrigin:'https://api.test.cashneuro.ru',webOrigin:'https://test.cashneuro.ru',release:artifact,
 databaseIdentity:{clusterSystemIdentifier:'1234567890123456789',databaseOid:'16384',connectionPort:5411,serverAddress:'127.0.0.1',clientAddress:'127.0.0.1',serverPort:5432},
 providerBinding:'d'.repeat(64),modelMetadataSha256:'e'.repeat(64),archiveBinding:'f'.repeat(64),pins:releaseContractPins,certificate:{contract:recognitionContract,
 primaryProfileId:'fixture-stage',revision:'fixture/1',provider:'cloud',endpoint:completionEndpoints.cloud,model:'openai/gpt-oss-120b',counterId:'fixture',templateHash:'1'.repeat(64),deploymentScope:'staging',
 pathMaxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,maxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,contextLimit:131072,outputLimit:1200,p95Ms:1000,timeoutMs:10000,features:[],price},
 counter:{method:'certified_utf8_upper_local/1',maxTokensPerByte:1,fixedTokens:64,evidenceSha256:'2'.repeat(64)},cost,owners:[owner],permitId:'stage-fixture-bootstrap',notBefore:start,expiresAt:end,
 modelPolicy:'one_certified_interpretation',sourcePolicy:'independent_signed_archive_only',ownerCostPolicy:nativeSharedMonthlyAiCostVersion,fallback:'deny_unproved'};
function envelope(value:unknown,purpose:'permit'|'artifact',key=purpose==='permit'?signKeys.privateKey:buildKeys.privateKey){
 const payload=JSON.stringify(value);return JSON.stringify({version:'cashneuro-recognition-staging-signed-envelope/1',purpose,payload,signature:sign(null,Buffer.from(payload),key).toString('hex')});
}
const valid=[JSON.stringify(trust),envelope(permit,'permit'),envelope(attested,'artifact'),actual,at] as const;
const denied={message:'ANALYZER_RECOGNITION_BOOTSTRAP_DENIED'};
test('independently signed artifact/permit with exact actual runtime hash is only a data inspection, not a launch capability',async()=>{
 const result=inspectRecognitionStagingBootstrapDocuments(...valid);
 assert.deepEqual(result,{artifact,permitId:permit.permitId,ownerId:owner.id,expiresAt:end,activation:'BLOCKED_FULL_RELEASE_ADMISSION_REQUIRED'});
 assert.equal(rootRecognitionTrustPath,'/etc/cashneuro/recognition-stage/release-trust.json');
 // No real root trust file is opened by this test. Even valid independently
 // signed fixture documents are data, not a private nominal boot handle.
 await assert.rejects(prepareRecognitionStagingBootstrapRuntime(result as unknown as StagingRecognitionBootstrap,{} as Config),denied);
 await assert.rejects(prepareRecognitionStagingBootstrapRuntime(structuredClone(result) as unknown as StagingRecognitionBootstrap,{} as Config),denied);
 retireRecognitionStagingBootstrap(result as unknown as StagingRecognitionBootstrap);
});
test('bootstrap refuses shared/swapped signer, mutated artifact, stale expiry, duplicate keys and mismatched exact runtime evidence',()=>{
 const t=JSON.stringify(trust),p=valid[1],a=valid[2];
 const check=(patch:Partial<{trust:string;permit:string;artifact:string;actual:typeof actual;at:number}>)=>assert.throws(()=>inspectRecognitionStagingBootstrapDocuments(patch.trust??t,patch.permit??p,patch.artifact??a,patch.actual??actual,patch.at??at),denied);
 check({trust:JSON.stringify({...trust,artifactPublicKeySpki:trust.permitPublicKeySpki})});
 check({trust:JSON.stringify({...trust,permitPublicKeySpki:spki(wrong.publicKey)})});
 check({trust:JSON.stringify({...trust,artifactPublicKeySpki:'0'.repeat(88)})});
 check({permit:envelope(permit,'permit',buildKeys.privateKey)});check({artifact:envelope(attested,'artifact',signKeys.privateKey)});
 check({permit:a,artifact:p});
 check({permit:envelope({...permit,release:{...artifact,tree:'9'.repeat(40)}},'permit')});
 check({artifact:envelope({...attested,artifact:{...artifact,revision:'9'.repeat(40)}},'artifact')});
 check({artifact:envelope({...attested,runtimeManifestFiles:322},'artifact')});
 check({artifact:envelope({...attested,expiresAt:new Date(at+1000).toISOString()},'artifact')});
 check({permit:envelope({...permit,owners:[owner,{id:'stage-fixture-second',email:'second@example.test'}]},'permit')});
 check({actual:{...actual,sourceSha256:'9'.repeat(64)}});check({actual:{...actual,files:actual.files+1}});check({actual:{...actual,paidCalls:1}});
 check({at:Date.parse(end)});check({trust:t.replace('"version":"cashneuro-','"version":"wrong","version":"cashneuro-')});
 check({permit:p+'\n'});check({artifact:JSON.stringify({...JSON.parse(a),purpose:'permit'})});
 const bad={...JSON.parse(p),signature:'1'.repeat(128)};check({permit:JSON.stringify(bad)});
});
