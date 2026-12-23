import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {Pool,type PoolClient} from 'pg';
import {createStagingAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {assistantTariffSource} from '../src/analyzer-assistant-settings.ts';
import {recognitionStagingReleaseVersion,releaseContractPins,pinRecognitionStagingRelease,retireRecognitionStagingRelease,
 readRecognitionStagingReleaseOwner,verifyRecognitionStagingDatabase,type StagingRecognitionDatabaseIdentity} from '../src/analyzer-recognition-staging-release.ts';
import {nativeSharedMonthlyAiCostVersion} from '../src/analyzer-native-shared-monthly-cost.ts';
import {openOperatorStatementArchive,operatorStatementArchiveBinding,retireOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {recognitionContract} from '../src/analyzer-recognition-dispatch.ts';
import {completionEndpoints} from '../src/benchmark-transport.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {issueRecognitionStagingApplicationRuntime,recognitionStagingApplicationVersion,isRecognitionStagingApplicationRuntime,
 requireRecognitionStagingApplicationAccess,readRecognitionStagingApplicationOwner,retireRecognitionStagingApplicationRuntime,matchesRecognitionStagingApplicationMount,type RecognitionStagingApplicationRuntime} from '../src/analyzer-recognition-staging-application-runtime.ts';
import {isRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import type {Config} from '../src/types.ts';
const at=new Date('2026-12-23T12:00:00.000Z'),until=new Date(at.getTime()+3600_000).toISOString();
const owner={id:'owner-release-fixture-stage',email:'owner@example.test'},apiOrigin='https://test.cashneuro.ru',webOrigin=apiOrigin,sourceSha256='a'.repeat(64);
const dbIdentity:StagingRecognitionDatabaseIdentity={clusterSystemIdentifier:'1234567890123456789',databaseOid:'16384',connectionPort:5411,serverAddress:'172.31.5.2',clientAddress:'172.31.5.1',serverPort:5432};

test('SQL identity adapter checks independently pinned cluster/db oid/endpoints/owner and denies absent grant or non-true result; mock is diagnostic, not live authority',async()=>{
 let seen=0;const diagnostic={async query(sql:string,params:unknown[]){seen++;
  for(const fragment of ["current_database()='finance_staging'","d.oid::text=$1","host(inet_server_addr())=$2","host(inet_client_addr())=$3","inet_server_port()=$4",
   "r.rolname='finance_api'","r.rolname=session_user","NOT r.rolsuper","NOT r.rolbypassrls","app.user_id","pg_catalog.pg_control_system()","=$6"])assert(sql.includes(fragment),fragment);
  assert.deepEqual(params,[dbIdentity.databaseOid,dbIdentity.serverAddress,dbIdentity.clientAddress,dbIdentity.serverPort,owner.id,dbIdentity.clusterSystemIdentifier]);
  return {rows:[{ok:true}]};}} as unknown as PoolClient;
 assert(await verifyRecognitionStagingDatabase(diagnostic,dbIdentity,owner.id));assert.equal(seen,1);
 for(const row of [{ok:false},{ok:'t'},undefined])assert(!await verifyRecognitionStagingDatabase({async query(){return {rows:row?[row]:[]};}} as unknown as PoolClient,dbIdentity,owner.id));
 assert(!await verifyRecognitionStagingDatabase({async query(){throw Error('permission denied for function pg_control_system');}} as unknown as PoolClient,dbIdentity,owner.id));
});

test('genuine signed staging pin with mocked metadata and exact static DSN does not mint runtime without actual independent stage KMS/SQL; copied handle cannot read or authorize',async()=>{
 const pool=new Pool({connectionString:'postgres://finance_api:fixture@127.0.0.1:5411/finance_staging',connectionTimeoutMillis:100});
 // The provider factory accepts this mocked metadata/bootstrap SQL, but
 // staged runtime explicitly requires genuine real Pool/Client + KMS and
 // actual physical identity. Restore original Pool method before testing.
 let sql=0,gets=0,posts=0;
 const fakeQuery=async(q:string)=>{sql++;assert(q.startsWith('SELECT '));return {rows:q.includes('current_user')?[{role:'finance_api',name:'finance_staging'}]:[]};};
 Object.defineProperty(pool,'query',{value:fakeQuery,configurable:true});
 const metadata={id:'openai/gpt-oss-120b',context_length:131072,max_model_len:131072,version:'local-metadata-fixture-1'},modelMetadataSha256=createHash('sha256').update(JSON.stringify(metadata)).digest('hex');
 const cost={projectId:'staging/recognition-release-fixture',projectPeriodStart:at.toISOString(),projectPeriodEnd:until,projectLimitRub:'9',sharedCustomerMonthlyCost:nativeSharedMonthlyAiCostVersion,
  price:{version:'test',currency:'RUB' as const,inputRubPerMillion:'15.86',outputRubPerMillion:'61'}};
 const settings={realm:'staging/finance' as const,apiKey:'synthetic-private-key-1234567890',allowedEmails:[owner.email],sourceSha256,modelMetadataSha256,maximumCalls:12,
  admission:{budgetSha256:'c'.repeat(64),spentAtoms:'1000000000',calls:58,stageCapAtoms:'10000000000',stageMaximumCalls:70},
  expiresAt:until,tariffCheckedAt:at.toISOString(),tariffSource:assistantTariffSource,cost};
 const archive=openOperatorStatementArchive({sourceBank:'tbank',profileId:'release-test-fixture-profile',verifierId:'independent-fixture',keyId:'fixture-key-1',hash:'8'.repeat(64),authority:'trusted_declaration_reader',sourceZone:'Europe/Moscow',tzdb:process.versions.tz!},Buffer.alloc(32,7));
 try{
  const provider=await createStagingAssistantProvider(pool,settings,async(url,options)=>{
   if(options?.method==='GET'&&String(url).endsWith('/models')){gets++;return new Response(JSON.stringify({data:[metadata]}));}posts++;throw Error('UNEXPECTED_NETWORK');
  },sourceSha256,()=>at);
  Reflect.deleteProperty(pool,'query');assert.equal(pool.query,Pool.prototype.query);
  const artifact={revision:'c'.repeat(40),tree:'d'.repeat(40),sourceSha256},archiveBinding=operatorStatementArchiveBinding(archive)!;
  const certificate={contract:recognitionContract,primaryProfileId:'staging-recognition-fixture',revision:'release-fixture/1',provider:'cloud' as const,endpoint:completionEndpoints.cloud,
   model:metadata.id,counterId:'certified-local-fixture',templateHash:'b'.repeat(64),deploymentScope:'staging',pathMaxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,
   maxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,contextLimit:131072,outputLimit:1200,p95Ms:1000,timeoutMs:10000,features:[],price:cost.price};
  const permit={version:recognitionStagingReleaseVersion,realm:'staging/finance',database:'finance_staging',apiOrigin,webOrigin,release:artifact,databaseIdentity:dbIdentity,
   providerBinding:recognitionDigest(provider.binding as any),modelMetadataSha256,archiveBinding,pins:releaseContractPins,certificate,
   counter:{method:'certified_utf8_upper_local/1',maxTokensPerByte:1,fixedTokens:64,evidenceSha256:'e'.repeat(64)},cost,
   owners:[owner],permitId:'independent-release-fixture-2',notBefore:at.toISOString(),expiresAt:until,modelPolicy:'one_certified_interpretation',sourcePolicy:'independent_signed_archive_only',
   ownerCostPolicy:nativeSharedMonthlyAiCostVersion,fallback:'deny_unproved'};
  const payload=JSON.stringify(permit),keys=generateKeyPairSync('ed25519'),pin=pinRecognitionStagingRelease({payload,signature:sign(null,Buffer.from(payload),keys.privateKey).toString('hex'),
   operatorPublicKey:keys.publicKey,artifact,database:'finance_staging',apiOrigin,webOrigin,pool,provider,archive},()=>at.getTime());
  assert.equal(readRecognitionStagingReleaseOwner(pin,pool,provider,owner.id)?.email,owner.email);
  const wrappingKey=Buffer.alloc(32,99),config:Config={environment:'staging',profile:'finance',pool,baseURL:apiOrigin,origin:webOrigin,authSecret:'x'.repeat(32),wrappingKey,assistantProvider:provider};
  const before=sql,deny=/ANALYZER_STAGING_APPLICATION_RUNTIME_DENIED/u;
  await assert.rejects(issueRecognitionStagingApplicationRuntime(config,pin,provider,archive,owner.id),deny);
  await assert.rejects(issueRecognitionStagingApplicationRuntime({...config,kmsKey:{realm:'staging/finance',bytes:wrappingKey,destroy(){}}},pin,provider,archive,owner.id),deny);
  await assert.rejects(issueRecognitionStagingApplicationRuntime(config,{...pin},provider,archive,owner.id),deny);
  await assert.rejects(issueRecognitionStagingApplicationRuntime(config,pin,provider,archive,'other-owner'),deny);
  const copy:RecognitionStagingApplicationRuntime=Object.freeze({version:recognitionStagingApplicationVersion,pool,database:'finance_staging',
   binding:{recognitionStagingApplication:recognitionStagingApplicationVersion,releaseBinding:pin.binding,archiveProfile:archiveBinding,scope:'model_stated_only'} as const});
  assert(!isRecognitionStagingApplicationRuntime(copy,pool));assert(!matchesRecognitionStagingApplicationMount(copy,config));assert(!matchesRecognitionStagingApplicationMount(copy,{...config,origin:'https://admin.test.cashneuro.ru',wrappingKey:Buffer.alloc(32,12)}));assert(!isRecognitionDeterministicRuntime(copy,pool));assert.equal(readRecognitionStagingApplicationOwner(copy,pool,owner.id),null);
  await assert.rejects(requireRecognitionStagingApplicationAccess({query:fakeQuery} as unknown as PoolClient,copy,pool,owner.id,async()=>{}),/ASSISTANT_PILOT_ACCESS_DENIED/u);
  retireRecognitionStagingApplicationRuntime(copy);retireRecognitionStagingRelease(pin);
  await assert.rejects(issueRecognitionStagingApplicationRuntime(config,pin,provider,archive,owner.id),deny);
  assert.equal(sql,before);assert.equal(pool.totalCount,0);assert.equal(gets,1);assert.equal(posts,0);
 }finally{Reflect.deleteProperty(pool,'query');retireOperatorStatementArchive(archive);await pool.end();}
});
