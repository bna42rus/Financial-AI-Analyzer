import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import type {Pool} from 'pg';
import {createStagingAssistantProvider,createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {assistantTariffSource} from '../src/analyzer-assistant-settings.ts';
import {operatorStatementArchiveBinding,openOperatorStatementArchive,openSyntheticStatementArchiveForHttp,retireOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {nativeSharedMonthlyAiCostVersion} from '../src/analyzer-native-shared-monthly-cost.ts';
import {recognitionStagingReleaseVersion,recognitionReleaseActivationBlock,releaseContractPins,pinRecognitionStagingRelease,readRecognitionStagingReleasePin,retireRecognitionStagingRelease,readSignedRecognitionStagingPermit} from '../src/analyzer-recognition-staging-release.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {recognitionContract,prepareRecognitionDispatch} from '../src/analyzer-recognition-dispatch.ts';
import {completionEndpoints} from '../src/benchmark-transport.ts';
import {projectRecognition} from '../src/analyzer-recognition-catalogue.ts';
const at=new Date('2026-12-23T12:00:00.000Z'),until=new Date(at.getTime()+3600_000).toISOString();
const owner={id:'owner-release-fixture-1',email:'owner@example.test'},sourceSha256='a'.repeat(64),origin='https://test.example.test',apiOrigin='https://api.test.example.test';
const metadata={id:'openai/gpt-oss-120b',context_length:131072,max_model_len:131072,version:'local-metadata-fixture-1'};
const modelMetadataSha256=createHash('sha256').update(JSON.stringify(metadata)).digest('hex');
const settings={realm:'staging/finance' as const,apiKey:'synthetic-private-key-1234567890',allowedEmails:[owner.email],sourceSha256,modelMetadataSha256,maximumCalls:12,
 admission:{budgetSha256:'c'.repeat(64),spentAtoms:'1000000000',calls:58,stageCapAtoms:'10000000000',stageMaximumCalls:70},
 expiresAt:until,tariffCheckedAt:at.toISOString(),tariffSource:assistantTariffSource,
 cost:{projectId:'staging/recognition-release-fixture',projectPeriodStart:at.toISOString(),projectPeriodEnd:until,projectLimitRub:'9',sharedCustomerMonthlyCost:nativeSharedMonthlyAiCostVersion,
  price:{version:'test',currency:'RUB' as const,inputRubPerMillion:'15.86',outputRubPerMillion:'61'}}};
const archiveProfile={sourceBank:'tbank',profileId:'release-test-fixture-profile',verifierId:'independent-fixture',keyId:'fixture-key-1',hash:'8'.repeat(64),authority:'trusted_declaration_reader' as const,sourceZone:'Europe/Moscow',tzdb:process.versions.tz!};
async function fixture(){
 let gets=0,posts=0,clock=at.getTime();const pool={async query(sql:string){assert.ok(sql.startsWith('SELECT '));return {rows:sql.includes('current_user')?[{role:'finance_api',name:'finance_staging'}]:[]};}} as unknown as Pool;
 const provider=await createStagingAssistantProvider(pool,settings,async(url,options)=>{
  if(options?.method==='GET'&&String(url).endsWith('/models')){gets++;return new Response(JSON.stringify({data:[metadata]}));}posts++;throw Error('UNEXPECTED_NETWORK');
 },sourceSha256,()=>new Date(clock));
 const archive=openOperatorStatementArchive(archiveProfile,Buffer.alloc(32,7)),keys=generateKeyPairSync('ed25519'),wrong=generateKeyPairSync('ed25519');
 const cert={contract:recognitionContract,primaryProfileId:'staging-recognition-fixture',revision:'release-fixture/1',provider:'cloud' as const,endpoint:completionEndpoints.cloud,
  model:metadata.id,counterId:'certified-local-fixture',templateHash:'b'.repeat(64),deploymentScope:'staging',pathMaxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,
  maxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,contextLimit:131072,outputLimit:1200,p95Ms:1000,timeoutMs:10000,features:[],price:settings.cost.price};
 const permit={version:recognitionStagingReleaseVersion,realm:'staging/finance',database:'finance_staging',apiOrigin,webOrigin:origin,
  release:{revision:'c'.repeat(40),tree:'d'.repeat(40),sourceSha256},databaseIdentity:{clusterSystemIdentifier:'1234567890123456789',databaseOid:'16384',connectionPort:5411,serverAddress:'127.0.0.1',clientAddress:'127.0.0.1',serverPort:5411},providerBinding:recognitionDigest(provider.binding as any),modelMetadataSha256,archiveBinding:operatorStatementArchiveBinding(archive),
  pins:releaseContractPins,certificate:cert,counter:{method:'certified_utf8_upper_local/1',maxTokensPerByte:1,fixedTokens:64,evidenceSha256:'e'.repeat(64)},cost:settings.cost,
  owners:[owner],permitId:'independent-release-fixture-1',notBefore:at.toISOString(),expiresAt:until,modelPolicy:'one_certified_interpretation',sourcePolicy:'independent_signed_archive_only',
  ownerCostPolicy:nativeSharedMonthlyAiCostVersion,fallback:'deny_unproved'};
 const signed=(v:unknown=permit)=>{const payload=JSON.stringify(v),signature=sign(null,Buffer.from(payload),keys.privateKey).toString('hex');return {payload,signature};};
 const cfg={...signed(),operatorPublicKey:keys.publicKey,artifact:permit.release,database:'finance_staging',apiOrigin,webOrigin:origin,pool,provider,archive};
 return {pool,provider,archive,keys,wrong,permit,cert,cfg,signed,now:()=>clock,advance:(to:number)=>{clock=to;},counts:()=>({gets,posts})};
}
const unauthorized={message:'ANALYZER_RECOGNITION_RELEASE_DENIED'};
test('genuine staging provider with mocked metadata only yields signed profile/counter; no grant, fetch or credentials',async()=>{
 const f=await fixture();try{
  const pin=pinRecognitionStagingRelease(f.cfg,f.now),r=readRecognitionStagingReleasePin(pin,f.pool,f.provider,owner.id,owner.email);assert.ok(r);assert.equal(r.activation,'BLOCKED_NO_LIVE_C10');
  assert.deepEqual(Object.keys(r).sort(),['activation','apiOrigin','archiveBinding','artifact','binding','certificate','cost','countTokens','databaseIdentity','webOrigin']);assert.equal(r.cost.sharedCustomerMonthlyCost,nativeSharedMonthlyAiCostVersion);
  assert.ok(!JSON.stringify(r).includes(settings.apiKey));
  const original='Объясни расчёт комиссии в гипотетическом примере.',context:never[]=[],basis={requestId:'synthetic-release-probe',sourceDigest:recognitionDigest(original),basisDigest:recognitionDigest({test:true}),contextDigest:recognitionDigest(context)};
  const p=projectRecognition({candidates:['calc:fee_assessment'],complete:true},basis,context,recognitionWire.bytePolicy.semanticMaxRequestBytes);assert.equal(p.status,'projection_ready');if(p.status!=='projection_ready')throw Error('projection');
  const quote=await prepareRecognitionDispatch({original,context,basis,projection:p.projection,deploymentScope:'staging',primaryProfileId:r.certificate.primaryProfileId,
   requiredFeatures:[],maxOutputTokens:200,deadline:45_000,tailMs:2000},r.certificate,{now:()=>0,current:async()=>!!readRecognitionStagingReleasePin(pin,f.pool,f.provider,owner.id,owner.email),countTokens:r.countTokens});
  assert.equal(quote.status,'ready');if(quote.status!=='ready')throw Error('quote');
  assert.equal(quote.quote.bound.inputTokens,Buffer.byteLength(quote.quote.body)+64);assert.ok(quote.quote.bound.inputTokens!==3500);
  await assert.rejects(r.countTokens(quote.quote.body,'0'.repeat(64),r.certificate),unauthorized);
  await assert.rejects(r.countTokens(quote.quote.body,quote.quote.wireDigest,{...r.certificate,templateHash:'0'.repeat(64)}),unauthorized);
  assert.equal(readRecognitionStagingReleasePin(structuredClone(pin),f.pool,f.provider,owner.id,owner.email),null);
  assert.equal(readRecognitionStagingReleasePin(pin,f.pool,f.provider,'another',owner.email),null);
  assert.equal(readRecognitionStagingReleasePin(pin,f.pool,f.provider,owner.id,'foreign@example.test'),null);
  f.advance(Date.parse(until));assert.equal(readRecognitionStagingReleasePin(pin,f.pool,f.provider,owner.id,owner.email),null);
  await assert.rejects(r.countTokens(quote.quote.body,quote.quote.wireDigest,r.certificate),unauthorized);
  assert.deepEqual(f.counts(),{gets:1,posts:0});
 }finally{retireOperatorStatementArchive(f.archive);}
});
test('signature, duplicate fields, provider, source, owner, archive, contract pins and budget reject independently',async()=>{
 const f=await fixture();try{
  const reject=(patch:Partial<typeof f.cfg>)=>assert.throws(()=>pinRecognitionStagingRelease({...f.cfg,...patch},f.now),unauthorized);
  reject({operatorPublicKey:f.wrong.publicKey});reject({operatorPublicKey:f.keys.privateKey});reject({signature:'0'.repeat(128)});reject({artifact:{...f.permit.release,sourceSha256:'a'.repeat(63)+'b'}});reject({artifact:{...f.permit.release,tree:'0'.repeat(40)}});reject({database:'finance_production'});reject({webOrigin:'https://other.example.test'});
  const duplicate=f.cfg.payload.replace('"realm":"staging/finance"','"realm":"production/finance","realm":"staging/finance"');
  assert.throws(()=>readSignedRecognitionStagingPermit(duplicate,sign(null,Buffer.from(duplicate),f.keys.privateKey).toString('hex'),f.keys.publicKey,f.now()),unauthorized);
  for(const p of [{realm:'production/finance'},{fallback:'legacy'},{ownerCostPolicy:'unknown'},
   {providerBinding:'0'.repeat(64)},{archiveBinding:'0'.repeat(64)},{modelMetadataSha256:'0'.repeat(64)},
   {pins:{...releaseContractPins,planHash:'0'.repeat(64)}},{owners:[{...owner,email:'different@example.test'}]},
   {owners:[{...owner,id:'synthetic-fixture'}]},{expiresAt:new Date(at.getTime()+90_000_000).toISOString()},
   {counter:{...f.permit.counter,evidenceSha256:'unproven'}},{certificate:{...f.cert,deploymentScope:'test'}},
   {certificate:{...f.cert,endpoint:'https://other.example.test'}},{certificate:{...f.cert,outputLimit:10000}},
   {cost:{...settings.cost,sharedCustomerMonthlyCost:undefined}},{cost:{...settings.cost,projectLimitEnforced:false}},
   {cost:{...settings.cost,price:{...settings.cost.price,inputRubPerMillion:'0.01'}}}])reject(f.signed({...f.permit,...p}));
  const fixtureArchive=openSyntheticStatementArchiveForHttp(Buffer.alloc(32,9),{ownerId:'synthetic-source-archive-0123456789abcdef',generation:'12345678-9abc-4def-8abc-0123456789ab',files:[{fileId:'12345678-9abc-4def-8abc-0123456789ac',accountId:'12345678-9abc-4def-8abc-0123456789ad'}]});
  try{reject({archive:fixtureArchive,...f.signed({...f.permit,archiveBinding:operatorStatementArchiveBinding(fixtureArchive)})});}finally{retireOperatorStatementArchive(fixtureArchive);}
  const zero=openOperatorStatementArchive(archiveProfile,Buffer.alloc(32));try{reject({archive:zero,...f.signed({...f.permit,archiveBinding:operatorStatementArchiveBinding(zero)})});}finally{retireOperatorStatementArchive(zero);}
  const synthetic=createTestAssistantProvider(f.pool,async()=>{throw Error('UNEXPECTED_FETCH');},settings.cost,[owner.email]);reject({provider:synthetic,...f.signed({...f.permit,providerBinding:recognitionDigest(synthetic.binding as any)})});
  const pin=pinRecognitionStagingRelease(f.cfg,f.now);retireRecognitionStagingRelease(pin);assert.equal(readRecognitionStagingReleasePin(pin,f.pool,f.provider,owner.id,owner.email),null);
  const pin2=pinRecognitionStagingRelease(f.cfg,f.now);retireOperatorStatementArchive(f.archive);assert.equal(readRecognitionStagingReleasePin(pin2,f.pool,f.provider,owner.id,owner.email),null);
  assert.deepEqual(f.counts(),{gets:1,posts:0});
 }finally{retireOperatorStatementArchive(f.archive);}
});
test('explicit staged startup request fails before DB URL/credentials/old route even with provider flag',()=>{
 const result=spawnSync(process.execPath,['--import','tsx','src/main.ts','--recognition-staging-release'],{cwd:new URL('../',import.meta.url),
  env:{...process.env,API_PROFILE:'finance',APP_ENV:'staging',ASSISTANT_ENABLED:'1',DATABASE_URL:'invalid',CREDENTIALS_DIRECTORY:'/no-release-test-credentials'},encoding:'utf8',timeout:15000});
 assert.notEqual(result.status,0);assert.match(result.stderr,new RegExp(recognitionReleaseActivationBlock));assert.ok(!result.stderr.includes('KMS')&&!result.stderr.includes('DATABASE_URL'));
});
