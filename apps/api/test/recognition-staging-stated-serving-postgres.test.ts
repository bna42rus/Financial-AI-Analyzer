/** Actual stock Fastify/BetterAuth and isolated named finance_staging PG18.
 * Only local injected mocks for provider/KMS; no real source, network or live
 * startup authorization. This exercises the new model-only staged C10 route. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash,generateKeyPairSync,randomBytes,randomUUID,sign} from 'node:crypto';
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {Pool} from 'pg';
import {alternativeExamples,alternativeReplies} from './recognition-alternative-c07-examples.ts';
import {privateNativeExamples} from './recognition-private-native-segment-examples.ts';
import {seedTwoSyntheticSameBankAccounts,recordIndependentSyntheticArchive} from './recognition-operator-statement-evidence.ts';
import {seedSyntheticPurchaseMonth} from './recognition-synthetic-purchase.ts';
import {readRecognitionCalendarSnapshots} from '../src/analyzer-recognition-ledger-window.ts';
import {postgresFixture} from './postgres.ts';
import {createServer} from '../src/server.ts';
import {createStagingAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {assistantTariffSource} from '../src/analyzer-assistant-settings.ts';
import {assistantRuntimeManifest} from '../src/analyzer-assistant-manifest.ts';
import {unlockKmsKey,kmsRealms} from '../src/kms.ts';
import {hashPassword} from '../src/crypto.ts';
import {prepareFinance,financeView} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import type {Config} from '../src/types.ts';
import {openOperatorStatementArchive,operatorStatementArchiveBinding,retireOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {stagingReceiptCompatibilityVersion,stagingLedgerApprovalVersion,recognitionStagingReleaseVersion,releaseContractPins,pinRecognitionStagingRelease,retireRecognitionStagingRelease} from '../src/analyzer-recognition-staging-release.ts';
import {installRecognitionStagingReceiptCompatibility,installRecognitionStagingLedgerApproval,issueRecognitionStagingApplicationRuntime,retireRecognitionStagingApplicationRuntime} from '../src/analyzer-recognition-staging-application-runtime.ts';
import {installStagingStatedCalculatorAuthorities,statedApplicationResource} from '../src/analyzer-recognition-stated-application.ts';
import {nativeSharedMonthlyAiCostVersion} from '../src/analyzer-native-shared-monthly-cost.ts';
import {recognitionContract} from '../src/analyzer-recognition-dispatch.ts';
import {recognitionWire,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {completionEndpoints} from '../src/benchmark-transport.ts';
const origin='https://test.cashneuro.ru',apiOrigin='https://api.test.cashneuro.ru',model='openai/gpt-oss-120b';
const terms='Вклад: сумма 2300 рублей; ставка 12% годовых; срок 6 месяцев; капитализация нет. Что получится?';
const reply={action:'compute',subject:'deposit',operation:'deposit_projection',parameters:{'deposit.principal':'230000','deposit.annualRate':'12','deposit.months':'6','deposit.capitalization':false}};
const hidden=privateNativeExamples[0]![1],publicClause=alternativeExamples[0]![1].replace(/^Рассчитай /u,'')+'. Что получится?';
const cut='; отдельно: ';

for(const selectedStageTest of ['baseline','preparation','exact','minimized'] as const)test(selectedStageTest==='minimized'?'operator staged minimized C04, polarity, private wire, one C07 and cold C10':selectedStageTest==='exact'?'operator staged exact Ref writer and reader, distinct approvals, fresh and cold, zero provider calls':selectedStageTest==='preparation'?'signed staged profile preparation, stock HTTP/PG and cold authorization, no activation':
 'staged attested ledger, typed native dialogue and private-local pair via stock C10 and SQL, mocked provider, no legacy fallback', {timeout:180000}, async t=>{
 const pg=await postgresFixture({name:'finance_staging'});let poolToClose:Pool|undefined;t.after(async()=>{await poolToClose?.end();await pg.close();});
 // This is ONLY a disposable owner-provisioned grant in the freshly created
 // test cluster. The production/runtime role never grants its own privilege.
 await pg.owner.query('GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system() TO finance_api');
 const {rows:[db]}=await pg.finance.query(`SELECT (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) AS "clusterSystemIdentifier",
  (SELECT oid::text FROM pg_database WHERE datname=current_database()) AS "databaseOid",host(inet_server_addr()) AS "serverAddress",host(inet_client_addr()) AS "clientAddress",inet_server_port() AS "serverPort"`);
 const opt=pg.finance.options,connectionPort=Number(opt.port),credential=new URL('postgresql://finance_api@127.0.0.1:'+connectionPort+'/finance_staging');credential.password=String(opt.password);
 const stagePool=new Pool({connectionString:credential.toString(),max:10});poolToClose=stagePool;
 const owner={id:'stage-fixture-owner',email:'owner-stage@example.test'},foreign={id:'stage-fixture-other',email:'foreign-stage@example.test'},password=randomBytes(24).toString('hex')+'!Aa';
 for(const a of [owner,foreign]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic stage actor',$2,true,now(),now())",[a.id,a.email]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-login',a.id,await hashPassword(password)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":10000}')`,[a.id]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[a.id]);
  await pg.owner.query(`INSERT INTO commerce.manual_grant(id,email,term,access_type,quota_policy,reason,creator,state,user_id,activated_at) VALUES($1,$2,'{}','Paid','{"source":"override","limit":10000}','Synthetic staged fixture','synthetic-test','active',$3,clock_timestamp())`,[a.id+'-grant',a.email,a.id]);
 }
 const dbc=await pg.finance.connect();let generation:string;
 try{await dbc.query('BEGIN');await dbc.query("SELECT set_config('app.user_id',$1,true)",[owner.id]);await prepareFinance(dbc,owner.id);await financeProfile(dbc,owner.id,{timezone:'Europe/Moscow',followsDevice:false});generation=(await financeView(dbc,owner.id)).generation;await dbc.query('COMMIT');}finally{dbc.release();}
 const dir=await mkdtemp(join(tmpdir(),'stated-staging-kms-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const realm='staging/finance',rsa=generateKeyPairSync('rsa',{modulusLength:2048}),auth=join(dir,'auth.json'),wrapped=join(dir,'wrapped.json'),wrappingKey=randomBytes(32);
 await writeFile(auth,JSON.stringify({id:'synthetic-kms-only',service_account_id:kmsRealms[realm].accountId,private_key:rsa.privateKey.export({type:'pkcs8',format:'pem'})}),{mode:0o600});
 await writeFile(wrapped,JSON.stringify({v:1,realm,keyId:kmsRealms[realm].keyId,versionId:'synthetic-version',ciphertext:'YQ=='}),{mode:0o600});
 let kmsCalls=0;t.mock.method(globalThis,'fetch',async(url:string)=>{kmsCalls++;
  if(url==='https://iam.api.cloud.yandex.net/iam/v1/tokens')return Response.json({iamToken:'synthetic-token',expiresAt:new Date(Date.now()+3600000).toISOString()});
  if(url==='https://kms.yandex/kms/v1/keys/'+kmsRealms[realm].keyId+':decrypt')return Response.json({keyId:kmsRealms[realm].keyId,versionId:'synthetic-version',plaintext:wrappingKey.toString('base64')});
  throw Error('UNEXPECTED_OUTSIDE_NETWORK');});
 const kms=await unlockKmsKey(realm,auth,wrapped);t.after(()=>kms.destroy());assert.equal(kmsCalls,2);
 const at=new Date(),freshAt=new Date(at.getTime()-2000).toISOString(),until=new Date(at.getTime()+3600000).toISOString();
 const {sourceSha256}=await assistantRuntimeManifest(),git=(...argv:string[])=>execFileSync('git',argv,{cwd:new URL('../../..',import.meta.url),encoding:'utf8'}).trim();
 const artifact={sourceSha256,revision:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}')};
 const metadata={id:model,context_length:131072,max_model_len:131072,version:'local-metadata-fixture-1'},modelMetadataSha256=createHash('sha256').update(JSON.stringify(metadata)).digest('hex');
 const cost={projectId:'staging/stated-serving-fixture',projectPeriodStart:freshAt,projectPeriodEnd:until,projectLimitRub:'10',sharedCustomerMonthlyCost:nativeSharedMonthlyAiCostVersion,
  price:{version:'local-staged-fixture-tariff',currency:'RUB' as const,inputRubPerMillion:'15.86',outputRubPerMillion:'61'}};
 const settings={realm,apiKey:'synthetic-staged-provider-key-1234567890',allowedEmails:[owner.email],sourceSha256,modelMetadataSha256,maximumCalls:12,
  admission:{budgetSha256:'c'.repeat(64),spentAtoms:'0',calls:58,stageCapAtoms:'10000000000',stageMaximumCalls:70},expiresAt:until,tariffCheckedAt:freshAt,tariffSource:assistantTariffSource,cost};
 let corrupt='',gets=0,calls=0,unknown=false;const seen:string[]=[];
 const provider=await createStagingAssistantProvider(stagePool,settings,async(url,o)=>{
  if(o?.method==='GET'&&String(url).endsWith('/models')){gets++;return Response.json({data:[metadata]});}
  assert.equal(String(url),completionEndpoints.cloud);assert.equal(o?.method,'POST');assert.equal(o?.redirect,'error');assert.equal((o?.headers as Record<string,string>).authorization,'Bearer '+settings.apiKey);
  const body=String(o?.body),request=JSON.parse(body),payload=JSON.parse(request.messages[1].content);seen.push(body);calls++;
  assert.equal(request.n,1);
  if(selectedStageTest==='minimized'){
   const {minimizedPrompt}=await import('../src/analyzer-recognition-minimized-policy.ts');
   assert.equal(request.messages[0].content,minimizedPrompt);assert.equal(request.messages.length,2);
   assert.deepEqual(Object.keys(payload).sort(),['version','query','candidates','slots'].sort());assert.equal(payload.version,'stated-text/1');
   const op=payload.candidates[0];assert.ok(['refinance','cash_runway'].includes(op));assert.deepEqual(payload.candidates,[op]);
   for(const secret of ['48123','4812300','рублей','разовые расходы','Мне бы понять','Секретов','@',owner.id,foreign.id,generation!,settings.apiKey])assert.ok(!body.includes(secret));
   const roles=op==='cash_runway'?['savings.initialCapital','budget.monthlyExpenses']:['loan.remainingBalance','refinance.currentRate','refinance.currentMonths','refinance.newRate','refinance.newMonths','refinance.upfrontFees'];
   assert.equal(payload.slots.length,roles.length);const bindings=Object.fromEntries(roles.map((role,i)=>{const a=payload.slots[i];assert.deepEqual(a.roles,[role]);return [role,a.ref];}));
   const relation=op==='cash_runway'?'as_stated':(payload.query.startsWith('Не учитывай')?'exclude:':'include:')+bindings['refinance.upfrontFees'];
   const hold=(await pg.owner.query("SELECT c.quoted_input_tokens,c.quoted_output_tokens FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step) WHERE r.user_id=$1 AND c.state='reserved' AND r.state='sent'",[owner.id])).rows;
   assert.deepEqual(hold,[{quoted_input_tokens:Buffer.byteLength(body)*2+48,quoted_output_tokens:1200}]);
   if(corrupt==='slot')bindings[roles[0]!]='vNotOffered';if(corrupt==='swap')[bindings[roles[2]!],bindings[roles[4]!]]=[bindings[roles[4]!],bindings[roles[2]!]];
   return Response.json({model,usage:{prompt_tokens:120,completion_tokens:58,total_tokens:178},choices:[{finish_reason:'stop',message:{role:'assistant',
    content:JSON.stringify({version:'role-links/1',operation:corrupt==='op'?'unauthorized':op,relation:corrupt==='polarity'?'as_stated':relation,bindings})}}]});
  }
  assert.deepEqual(payload.context,[]);assert.ok(payload.original===terms||payload.original===publicClause);
  for(const secret of [owner.id,generation!,foreign.id,'Личный исходный остаток','4,25 рубля','-6,75 рубля','2847'])assert.ok(!body.includes(secret));
  const hold=(await pg.owner.query(`SELECT c.quoted_input_tokens,c.quoted_output_tokens,r.state,r.usage_state,c.state AS cs FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step) WHERE c.user_id=$1 AND c.state='reserved'`,[owner.id])).rows;
  assert.equal(hold.length,1);assert.deepEqual(hold[0],{quoted_input_tokens:Buffer.byteLength(body)+64,quoted_output_tokens:1200,state:'sent',usage_state:'unknown',cs:'reserved'});
  if(unknown)throw Error('SYNTHETIC_DELIVERY_UNKNOWN');
  return Response.json({model,usage:{prompt_tokens:500,completion_tokens:58,total_tokens:558},choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify({tasks:[payload.original===terms?reply:alternativeReplies.deposit_net]})}}]});
 },sourceSha256);
 const archiveKey=randomBytes(32),archiveProfile={sourceBank:'tbank',profileId:'staged-only-fixture',verifierId:'independent-stage-fixture',keyId:'fixture-key-1',hash:'8'.repeat(64),authority:'trusted_declaration_reader' as const,sourceZone:'Europe/Moscow',tzdb:process.versions.tz!};
 const archive=openOperatorStatementArchive(archiveProfile,archiveKey);
 t.after(()=>retireOperatorStatementArchive(archive));
 const seedClient=await pg.finance.connect();let january:Awaited<ReturnType<typeof seedSyntheticPurchaseMonth>>,snapshots:Awaited<ReturnType<typeof readRecognitionCalendarSnapshots>>;
 try{await seedClient.query('BEGIN');await seedClient.query("SELECT set_config('app.user_id',$1,true)",[owner.id]);
  await seedTwoSyntheticSameBankAccounts(seedClient,owner.id);
  january=await seedSyntheticPurchaseMonth(seedClient,owner.id,{record:async()=>{},forget(){}},'01','all');
  snapshots=await readRecognitionCalendarSnapshots(seedClient,{ownerId:owner.id,generation},january.files);
  await seedClient.query('COMMIT');
 }finally{seedClient.release();}
 await recordIndependentSyntheticArchive(pg.owner,{owner:owner.id,generation},january.seeds,snapshots,archiveProfile,archiveKey,'9'.repeat(64));
 const cert={contract:recognitionContract,primaryProfileId:'staged-fixture-financial',revision:'staged-fixture/1',provider:'cloud' as const,endpoint:completionEndpoints.cloud,model,counterId:'certified-local-fixture',templateHash:'b'.repeat(64),deploymentScope:'staging',pathMaxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,maxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,contextLimit:131072,outputLimit:1200,p95Ms:1000,timeoutMs:10000,features:[],price:cost.price};
 const permit={version:recognitionStagingReleaseVersion,realm,database:'finance_staging',apiOrigin,webOrigin:origin,release:artifact,databaseIdentity:{...db,connectionPort},providerBinding:recognitionDigest(provider.binding as any),modelMetadataSha256,archiveBinding:operatorStatementArchiveBinding(archive),pins:releaseContractPins,certificate:cert,counter:{method:'certified_utf8_upper_local/1',maxTokensPerByte:1,fixedTokens:64,evidenceSha256:'e'.repeat(64)},cost,owners:[owner],permitId:'stage-fixture-only-1',notBefore:freshAt,expiresAt:until,modelPolicy:'one_certified_interpretation',sourcePolicy:'independent_signed_archive_only',ownerCostPolicy:nativeSharedMonthlyAiCostVersion,fallback:'deny_unproved'};
 const keys=generateKeyPairSync('ed25519'),payload=JSON.stringify(permit),signature=sign(null,Buffer.from(payload),keys.privateKey).toString('hex');
 const issuePin=(renewed=false)=>{
  const p=renewed?JSON.stringify({...permit,permitId:'stage-fixture-renewal-2'}):payload,s=renewed?sign(null,Buffer.from(p),keys.privateKey).toString('hex'):signature;
  return pinRecognitionStagingRelease({payload:p,signature:s,operatorPublicKey:keys.publicKey,artifact,database:'finance_staging',apiOrigin,webOrigin:origin,pool:stagePool,provider,archive});
 };
 const config:Config={profile:'finance',environment:'staging',pool:stagePool,origin,baseURL:apiOrigin,assistantProvider:provider,authSecret:randomBytes(40).toString('hex'),wrappingKey:kms.bytes,kmsKey:kms};
 await assert.rejects(createServer(config),/ANALYZER_RECOGNITION_STAGING_ACTIVATION_BLOCKED/);
 let ledgerEnabled=false;
 async function start(renewed=false,legacy=true){const pin=issuePin(renewed),runtime=await issueRecognitionStagingApplicationRuntime(config,pin,provider,archive,owner.id);if(legacy)installStagingStatedCalculatorAuthorities(runtime,stagePool,owner.id);
  assert.equal(statedApplicationResource(runtime,stagePool,owner.id,'registry_proposal_single'),null);
  assert.equal(statedApplicationResource(runtime,stagePool,owner.id,'proposal_single'),null,'a signed existing stage release never enables unclassified proposal text');
  const grant={version:stagingLedgerApprovalVersion,releaseBinding:pin.binding,archiveBinding:operatorStatementArchiveBinding(archive),ownerId:owner.id,scope:'exact_closed_ledger_total',notBefore:freshAt,expiresAt:until};
  const approve=()=>{
   const p=JSON.stringify(grant),valid=sign(null,Buffer.from(p),keys.privateKey).toString('hex');
   assert.throws(()=>installRecognitionStagingLedgerApproval(runtime,stagePool,owner.id,p,'0'.repeat(128)));
   const unrelatedSigner=generateKeyPairSync('ed25519');
   assert.throws(()=>installRecognitionStagingLedgerApproval(runtime,stagePool,owner.id,p,sign(null,Buffer.from(p),unrelatedSigner.privateKey).toString('hex')));
   for(const altered of [{...grant,ownerId:foreign.id},{...grant,archiveBinding:'0'.repeat(64)},{...grant,scope:'all_ledger'},
    {...grant,expiresAt:freshAt}]){
    const changed=JSON.stringify(altered);
    assert.throws(()=>installRecognitionStagingLedgerApproval(runtime,stagePool,owner.id,changed,sign(null,Buffer.from(changed),keys.privateKey).toString('hex')));
   }
   installRecognitionStagingLedgerApproval(runtime,stagePool,owner.id,p,valid);ledgerEnabled=true;};
  if(ledgerEnabled)approve();
  const migrate=(prior:{releaseBinding:string;deterministicRecognition:string;approvalDigest?:string})=>{
   const approval={version:stagingReceiptCompatibilityVersion,oldReleaseBinding:prior.releaseBinding,newReleaseBinding:pin.binding,
    archiveBinding:operatorStatementArchiveBinding(archive),ownerId:owner.id,scope:prior.deterministicRecognition,
    oldApprovalDigest:prior.approvalDigest??null,newApprovalDigest:prior.approvalDigest?createHash('sha256').update(JSON.stringify(grant)).digest('hex'):null,
    notBefore:freshAt,expiresAt:until,policy:'current_completed_exact_read_only'};
   const install=(x:object,oldPayload=payload,oldSignature=signature)=>{
    const text=JSON.stringify(x);installRecognitionStagingReceiptCompatibility(runtime,stagePool,owner.id,
     {payload:text,signature:sign(null,Buffer.from(text),keys.privateKey).toString('hex'),previousPermit:oldPayload,previousSignature:oldSignature});};
   for(const invalid of [{...approval,ownerId:foreign.id},{...approval,newReleaseBinding:'0'.repeat(64)},{...approval,archiveBinding:'0'.repeat(64)},
    {...approval,expiresAt:freshAt},{...approval,scope:'all_ledger'}])assert.throws(()=>install(invalid));
   assert.throws(()=>install(approval,payload,'0'.repeat(128)));
   install(approval);
  };
  const server=await createServer(config,undefined,undefined,runtime);return {server,runtime,pin,approve,migrate,close:async()=>{try{await server.close();}finally{retireRecognitionStagingApplicationRuntime(runtime);retireRecognitionStagingRelease(pin);}}};}
 let h=await start();try{
  async function post(url:string,payload:object,cookie='',headers:Record<string,string>={}){const r=await h.server.fastify.inject({method:'POST',url,payload,headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{}),...headers}});return {s:r.statusCode,v:r.json(),cookie:r.cookies.map(c=>c.name+'='+c.value).join('; ')};}
  const login=await post('/auth/sign-in/email',{email:owner.email,password}),other=await post('/auth/sign-in/email',{email:foreign.email,password});assert.equal(login.s,200,JSON.stringify(login.v));assert.equal(other.s,200,JSON.stringify(other.v));
  const cookie=login.cookie,c=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},cookie);assert.equal(c.s,200,JSON.stringify(c.v));
  async function fresh(text:string){const chatId=randomUUID(),r=await post('/finance/analyzer-chat',{id:chatId,create:true},cookie);assert.equal(r.s,200,JSON.stringify(r.v));return {id:randomUUID(),chatId,chatEpoch:r.v.chatEpoch,generation,globalRevision:c.v.revision,text};}
  type Turn=Awaited<ReturnType<typeof fresh>>;const go=(q:Turn)=>post('/finance/analyzer-task',q,cookie);
  const ledger=async(q:Turn)=>(await pg.owner.query(`SELECT r.step,r.state,r.usage_state,c.state AS cs,c.quoted_input_tokens,c.quoted_output_tokens,c.settled_atoms::text AS spent,(SELECT count(*)::int FROM commerce.analyzer_usage u WHERE u.user_id=r.user_id AND u.request_id=r.request_id) AS units FROM commerce.analyzer_request r JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step) WHERE r.user_id=$1 AND r.request_id=$2`,[owner.id,q.id])).rows;
  if(selectedStageTest!=='baseline'){
   const {stagedProfileSpecs,stagedPreparationVersion,prepareStagingProfile,readPreparedStagingProfile,previewMinimizedStagingProposal,previewPreparedRefCompatibility,retireStagingProfilePreparation}=
    await import('../src/analyzer-recognition-staging-profile-preparation.ts');
   const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
   const {issueRecognitionExtractionSource}=await import('../src/analyzer-recognition-extraction-source.ts');
   const envelope=(x:object,key=keys.privateKey)=>{const payload=JSON.stringify(x);return {payload,signature:sign(null,Buffer.from(payload),key).toString('hex')};};
   const draft=(feature:keyof typeof stagedProfileSpecs)=>({version:stagedPreparationVersion,phase:'preparation_only_no_activation',
    realm,releaseBinding:h.pin.binding,artifact,basePins:releaseContractPins,archiveBinding:operatorStatementArchiveBinding(archive),ownerId:owner.id,
    profile:stagedProfileSpecs[feature].profile,profilePolicy:stagedProfileSpecs[feature],notBefore:freshAt,expiresAt:until});
   const original=draft('reference'),ref=envelope(original),prop=envelope(draft('proposal'));
   if(selectedStageTest==='minimized'){
    const {installStagedMinimizedProposal}=await import('../src/analyzer-recognition-stated-application.ts');
    const {minimizedPolicy}=await import('../src/analyzer-recognition-minimized-policy.ts');
    let pc:typeof prop|null=prop,active:typeof prop|null=null;
    const prep=()=>prepareStagingProfile(h.runtime,stagePool,owner.id,'proposal',()=>pc);
    const {readReviewedCounterEvidence,counterEvidencePolicy,currentReviewedCounter}=await import('../src/analyzer-recognition-counter-evidence.ts');
    const local=join(dir,'public-counter');await mkdir(local);
    // Disposable proof of the binding, not independent evidence of any real provider's tokenizer.
    const hash=(x:string)=>createHash('sha256').update(x).digest('hex');
    const files={'model-card.json':JSON.stringify(metadata),'tokenizer.blob':'fixture tokenizer','chat-template.blob':'fixture template',
     'provider-stack-proof.blob':'fixture stack','bound-proof.blob':'fixture bound'};
    for(const [path,data] of Object.entries(files))await writeFile(join(local,path),data);
    const review=JSON.stringify({policy:counterEvidencePolicy,artifact,notBefore:freshAt,expiresAt:until,modelMetadataSha256,
     members:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,hash(v)])),maxTokensPerByte:2,fixedTokens:48});
    const digest=hash(review);await writeFile(join(local,'counter-review.json'),review);
    await assert.rejects(readReviewedCounterEvidence(local,'7'.repeat(64),artifact));
    await writeFile(join(local,'chat-template.blob'),'different');await assert.rejects(readReviewedCounterEvidence(local,digest,artifact));
    await writeFile(join(local,'chat-template.blob'),files['chat-template.blob']);const verified=await readReviewedCounterEvidence(local,digest,artifact);
    let liveCounter:typeof verified|null=verified;
    assert.equal(currentReviewedCounter({...verified},artifact,modelMetadataSha256,verified),false);
    let hp=prep();const doc={version:'cashneuro-staging-minimized-serving-approval/1',phase:minimizedPolicy.phase,realm,releaseBinding:h.pin.binding,
     artifact,archiveBinding:operatorStatementArchiveBinding(archive),basePins:releaseContractPins,ownerId:owner.id,preparedNamespace:hp.namespace,
     registry:stagedProfileSpecs.proposal.registry,policy:minimizedPolicy,counter:{version:minimizedPolicy.counter,model,evidenceSha256:digest,maxTokensPerByte:2,fixedTokens:48},notBefore:freshAt,expiresAt:until};
    const install=()=>installStagedMinimizedProposal(h.runtime,stagePool,owner.id,hp,()=>active,()=>liveCounter);
    for(const bad of [prop,envelope(doc,generateKeyPairSync('ed25519').privateKey),envelope({...doc,ownerId:foreign.id}),envelope({...doc,registry:'0'.repeat(64)}),
     envelope({...doc,expiresAt:freshAt}),envelope({...doc,policy:{...minimizedPolicy,disclosure:'raw'}}),envelope({...doc,counter:{...doc.counter,fixedTokens:0}}),envelope({...doc,counter:{...doc.counter,evidenceSha256:'1'.repeat(64)}}),envelope({...doc,artifact:{...artifact,tree:'0'.repeat(40)}})]){
      active=bad;assert.throws(install);}
    const fields='остаток долга: 48123 рублей; текущая ставка: 12% годовых; текущий срок: 12 месяцев; новая ставка: 5% годовых; новый срок: 12 месяцев; разовые расходы: 100 рублей; оба кредита аннуитетные';
    const title='Мне бы понять, что даст рефинансирование: ',tx=(yes:boolean)=>(yes?'Учитывай':'Не учитывай')+' разовые расходы. '+title+fields;
    const qa=await fresh(tx(true)),qb=await fresh(tx(false));assert.notEqual((await go(qa)).v.result?.status,'ok');assert.equal(calls,0);
    active=envelope(doc);install();assert.throws(install);assert.equal(statedApplicationResource(h.runtime,stagePool,foreign.id,'minimized_single'),null);
    const results:Awaited<ReturnType<typeof go>>["v"][]=[];for(const q of [qa,qb]){
     const raw=await go(q);assert.equal(raw.s,200,JSON.stringify(raw.v));assert.equal(raw.v.result?.status,'ok',JSON.stringify(raw.v));
     assert.equal(raw.v.result.understandingCalls,1);assert.equal(raw.v.answer.calculation.kind,'refinance');results.push(raw.v);
     const holds=await ledger(q);assert.equal(holds.length,1);assert.equal(holds[0].cs,'settled');assert.equal(holds[0].units,1);assert.ok(BigInt(holds[0].spent)>0n);
    }
    const metric=(i:number,key:string)=>BigInt(results[i].answer.calculation.metrics.find((m:any)=>m.metricId===key).value);
    assert.equal(metric(0,'cost'),10000n);assert.equal(metric(1,'cost'),0n);assert.equal(metric(1,'net_result')-metric(0,'net_result'),10000n);
    assert.match(results[1].answer.text,/исключены только из этого сценария/u);assert.notEqual(seen[0],seen[1]);assert.equal(calls,2);
    for(const text of [tx(true)+'; клиент Секретов',tx(true)+'; «мой счёт»',tx(true)+'; iban ABC123',
     tx(true).replace('; оба кредита аннуитетные',''),tx(true).replace('48123 рублей','48123 рублей если банк согласится')]){
     const bad=await fresh(text);assert.notEqual((await go(bad)).v.result?.status,'ok');assert.deepEqual(await ledger(bad),[]);assert.equal(calls,2);
    }
    const second=await go(await fresh('Мне бы понять, на сколько хватит денег: без доходов; уже накоплено: 2501 рубль; расходы на жизнь: 1000 рублей в месяц'));
    assert.equal(second.v.answer.calculation.kind,'cash_runway');assert.equal(second.v.answer.calculation.metrics.find((m:any)=>m.metricId==='months').value,'2');
    assert.equal(calls,3);
    const existing=await fresh('Рассчитай '+fields.replace(/^остаток долга/u,'рефинансирование: остаток долга'));
    await go(existing);assert.equal(calls,3,'no paid slot for an explicit local arithmetic request');assert.deepEqual(await ledger(existing),[]);
    for(corrupt of ['slot','swap','op','polarity']){
      const n:number=calls;const bad=await fresh(tx(false)),r=await go(bad);assert.notEqual(r.v.result?.status,'ok');assert.ok(!r.v.answer?.calculation);assert.equal(calls,n+1);await go(bad);assert.equal(calls,n+1,'invalid response cannot obtain another slot');
    }
    corrupt='';const n=calls;assert.ok([403,404,409].includes((await post('/finance/analyzer-task',qa,other.cookie)).s));assert.equal(calls,n);
    const view=async()=>{const r=await post('/finance/analyzer-state',{chatId:qb.chatId,search:''},cookie);return r.v.chats?.find((x:any)=>x.id===qb.chatId)?.messages.find((m:any)=>m.id===qb.id)?.recognitionDisplay?.kind;};
    assert.equal(await view(),'current_verified');await h.close();h=await start(false,false);assert.notEqual((await go(qb)).s,200);assert.notEqual(await view(),'current_verified');assert.equal(calls,n);
    hp=prep();install();const replay=await go(qb);assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);assert.deepEqual(replay.v.answer,results[1].answer);
    assert.equal(calls,n);assert.equal(await view(),'current_verified');active=null;assert.notEqual(await view(),'current_verified');assert.notEqual((await go(qb)).s,200);assert.equal(calls,n);
    const fallback=await fresh(terms);await go(fallback);assert.equal(calls,n,'revoked minimized mount remains closed');
    await h.close();h=await start();hp=prep();active=envelope(doc);install();pc=null;assert.notEqual((await go(qa)).s,200);assert.equal(calls,n);
    await h.close();h=await start(false,false);pc=prop;hp=prep();install();liveCounter=null;assert.notEqual(await view(),'current_verified');assert.notEqual((await go(qb)).s,200);assert.equal(calls,n);return;
   }
   if(selectedStageTest==='exact'){
    const {installStagedExactWriter,readStagedExactWriter,stagedExactServingVersion}=await import('../src/analyzer-recognition-staging-exact-serving.ts');
    const {stagingExactServingApprovalVersion}=await import('../src/analyzer-recognition-staging-release.ts');
    let publishedPrep:typeof ref|null=ref,publishedServing:typeof ref|null=null;
    const prep=()=>prepareStagingProfile(h.runtime,stagePool,owner.id,'reference',()=>publishedPrep);
    let hp=prep();
    const serving={...original,version:stagingExactServingApprovalVersion,phase:'execute_and_reopen_current_terminal_ref_v2',
     preparedNamespace:hp.namespace};const {profile:unused,...authorization}=serving;void unused;
    const install=()=>installStagedExactWriter(h.runtime,stagePool,owner.id,hp,()=>publishedServing);
    const wrongKey=generateKeyPairSync('ed25519');
    for(const invalid of [ref,envelope(authorization,wrongKey.privateKey),envelope({...authorization,ownerId:foreign.id}),
     envelope({...authorization,preparedNamespace:'0'.repeat(64)}),envelope({...authorization,profilePolicy:stagedProfileSpecs.proposal}),
     envelope({...authorization,artifact:{...artifact,tree:'0'.repeat(40)}}),envelope({...authorization,expiresAt:freshAt})]){
     publishedServing=invalid;assert.throws(install,/EXACT_SERVING_DENIED/);
    }
    const grantShape=prepareStagingProfile(h.runtime,stagePool,owner.id,'proposal',()=>prop);
    const policyBasis={ownerId:owner.id,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
     globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null};
    const recognize=(q:string)=>{const budget=()=>recognitionWorkBudget(1000,()=>0,65536),frame={requestId:randomUUID(),sourceDigest:recognitionDigest(q),basisDigest:recognitionDigest(policyBasis)};
     const s=issueRecognitionExtractionSource(frame,q,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());if(s.status!=='issued')return null;
     return previewMinimizedStagingProposal(grantShape,h.runtime,stagePool,s.source,policyBasis,budget());};
    const body='Мне бы понять, что даст рефинансирование: остаток долга: 48123 рублей; текущая ставка: 12% годовых; оставшийся срок: 12 месяцев; новая ставка: 5% годовых; новый срок: 12 месяцев; разовые расходы: 100 рублей';
    const include=recognize('Учитывай разовые расходы. '+body),exclude=recognize('Не учитывай разовые расходы. '+body);
    assert.ok(include);assert.deepEqual(include,exclude,'same wire and operand order, opposite financial instruction; no informative transport');
    const readonlyData=async()=>(await pg.owner.query('SELECT (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM finance.transaction t) AS tx, (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM finance.account a) AS accounts')).rows;
    const before=await readonlyData();
    const tx='Подсчитай налог по заданным ставкам: доход 1000 рублей, необлагаемая сумма 100 рублей, ступени до 500 рублей 10% / остальное 20%, округление до копеек';
    const dest='Рассчитай формулу «Разница»: a-b; где a (сумма, рублей)=из раздела 1 (Налог) | b (порог, рублей)=30';
    const q=await fresh(tx+'; '+dest);publishedServing=null;
    assert.notEqual((await go(q)).v.result?.status,'ok');assert.equal(calls,0);
    publishedServing=envelope(authorization);install();const signed=readStagedExactWriter(h.runtime,stagePool,owner.id)!;
    assert.ok(signed);assert.equal(signed.binding.deterministicRecognition,stagedExactServingVersion);assert.equal(readStagedExactWriter(h.runtime,stagePool,foreign.id),null);
    const result=await go(q);assert.equal(result.s,200,JSON.stringify(result.v));assert.equal(result.v.result.status,'ok');assert.equal(result.v.result.understandingCalls,0);
    const sections=result.v.answer.report.sections;assert.equal(sections.length,2);assert.equal(sections[0].calculation.kind,'tax_by_rules');
    assert.equal(sections[1].calculation.metrics.find((m:any)=>m.metricId==='formula_money').value,'10000');
    const saved=(await pg.owner.query('SELECT request FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[owner.id,q.id])).rows[0];
    assert.deepEqual(saved.request.binding,signed.binding);assert.deepEqual(await ledger(q),[]);
    const display=async()=>{const r=await post('/finance/analyzer-state',{chatId:q.chatId,search:''},cookie);return r.v.chats?.find((x:any)=>x.id===q.chatId)?.messages.find((m:any)=>m.id===q.id);};
    assert.equal((await display())?.recognitionDisplay.kind,'current_verified');
    assert.ok([403,404,409].includes((await post('/finance/analyzer-task',q,other.cookie)).s));assert.equal(calls,0);
    await h.close();h=await start();assert.notEqual((await display())?.recognitionDisplay.kind,'current_verified');assert.notEqual((await go(q)).s,200);
    hp=prep();install();const replay=await go(q);assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);assert.deepEqual(replay.v.answer,result.v.answer);
    assert.equal((await display())?.recognitionDisplay.kind,'current_verified');
    for(const text of [tx.replace('1000 рублей','1000,01 рубля')+'; '+dest,tx+'; '+dest.replace('из раздела 1','из раздела 2')]){
     const bad=await fresh(text);assert.notEqual((await go(bad)).v.result?.status,'ok');assert.deepEqual(await ledger(bad),[]);
    }
    // Signatures may remain mathematically valid. Current operator custody, not
    // stored JSON, governs both the next write and reopening the completed head.
    publishedServing=null;assert.notEqual((await display())?.recognitionDisplay.kind,'current_verified');assert.notEqual((await go(q)).s,200);
    await h.close();h=await start();hp=prep();assert.throws(install);
    publishedServing=envelope(authorization);install();publishedPrep=null;
    assert.notEqual((await go(q)).s,200);assert.notEqual((await display())?.recognitionDisplay.kind,'current_verified');
    assert.deepEqual(await ledger(q),[]);assert.deepEqual(await readonlyData(),before);assert.equal(calls,0);
    // A cold runtime bound to another base release cannot import either old
    // supplement, even with correct signature bytes from the same custodian.
    publishedPrep=ref;await h.close();h=await start(true);assert.throws(prep);return;
   }
   const alt=generateKeyPairSync('ed25519');let active:typeof ref|null=ref,proposalActive:typeof prop|null=prop;
   const prepare=(f:'reference'|'proposal',current:()=>typeof ref|null)=>prepareStagingProfile(h.runtime,stagePool,owner.id,f,current);
   for(const changed of [{...original,ownerId:foreign.id},{...original,releaseBinding:'1'.repeat(64)},
    {...original,artifact:{...artifact,tree:'0'.repeat(40)}},{...original,archiveBinding:'0'.repeat(64)},
    {...original,profilePolicy:{...original.profilePolicy,registry:'0'.repeat(64)}},{...original,profilePolicy:{...original.profilePolicy,source:'all_ledger'}},
    {...original,phase:'serve'},{...original,expiresAt:freshAt},{...original,notBefore:until}]){
    assert.throws(()=>prepare('reference',()=>envelope(changed)),/PREPARATION_DENIED/);
   }
   assert.throws(()=>prepare('reference',()=>envelope(original,alt.privateKey)),/PREPARATION_DENIED/);
   assert.throws(()=>prepare('reference',()=>prop));assert.throws(()=>prepare('reference',()=>({payload,signature})));
   for(const changed of [{disclosure:'original'},{maxWeakCalls:2},{budget:'unmetered'}])assert.throws(()=>prepare('proposal',()=>envelope({...draft('proposal'),
    profilePolicy:{...stagedProfileSpecs.proposal,...changed}})));
   const a=prepare('reference',()=>active),b=prepare('proposal',()=>proposalActive);
   const get=(x:typeof a,id=owner.id)=>readPreparedStagingProfile(x,h.runtime,stagePool,id);
   assert.deepEqual(get(a),{...a,canDispatch:false,canExecute:false,canPublish:false,canReplay:false});assert.equal(get(a,foreign.id),null);
   assert.equal(get({...a}),null);assert.notEqual(a.namespace,b.namespace);
   assert.equal(previewPreparedRefCompatibility(a,h.runtime,stagePool,owner.id,'income_allocation.cashflow','financial_expression','formula.variables.value','monthly_money')?.canMaterialize,false);
   assert.equal(previewPreparedRefCompatibility(a,h.runtime,stagePool,owner.id,'income_allocation.cashflow','financial_expression','formula.variables.value','money'),null);
   const basis={ownerId:owner.id,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null};
   const inspect=(q:string)=>{const frame={requestId:randomUUID(),sourceDigest:recognitionDigest(q),basisDigest:recognitionDigest(basis)},budget=()=>recognitionWorkBudget(1000,()=>0,65536);
    const x=issueRecognitionExtractionSource(frame,q,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());if(x.status!=='issued')return null;
    return previewMinimizedStagingProposal(b,h.runtime,stagePool,x.source,basis,budget());};
   const refi='Мне бы понять, что даст рефинансирование: остаток долга: 48123 рублей; текущая ставка: 12% годовых; оставшийся срок: 12 месяцев; новая ставка: 5% годовых; новый срок: 12 месяцев; разовые расходы: 100 рублей';
   const small=inspect(refi);assert.ok(small);assert.deepEqual(Object.keys(small).sort(),['version','candidates','roles','units'].sort());
   assert.deepEqual(small,inspect(refi.replace('48123','27900')));assert.ok(!JSON.stringify(small).includes('48123'));assert.ok(!JSON.stringify(small).includes(owner.id));
   assert.equal(inspect(refi+'; по моей выписке'),null);
   // Ordinary staged HTTP remains under its existing identity. The sidecar
   // cannot serve a proposal, add a Ref, inherit a cached C10 result or bill C07.
   const proof=await fresh('Посчитай 15% от 2847 рублей'),ok=await go(proof);assert.equal(ok.s,200,JSON.stringify(ok.v));
   assert.equal(ok.v.answer.calculation.metrics.find((m:any)=>m.metricId==='share').value,'42705');assert.deepEqual(await ledger(proof),[]);
   const blocked=await fresh(refi),out=await go(blocked);assert.ok(out.s!==200||out.v.result.status!=='ok');assert.equal(calls,0);assert.deepEqual(await ledger(blocked),[]);
   const oldScope=a.namespace;await h.close();h=await start();
   assert.equal(get(a),null);const cold=prepare('reference',()=>active);assert.equal(cold.namespace,oldScope);assert.equal(get(cold)?.canReplay,false);
   const repeated=await go(proof);assert.equal(repeated.s,200,JSON.stringify(repeated.v));assert.equal(repeated.v.result.replayed,true);assert.deepEqual(repeated.v.answer,ok.v.answer);
   active=envelope({...original,expiresAt:new Date(Date.parse(until)-1000).toISOString()});assert.equal(get(cold),null);
   const replaced=prepare('reference',()=>active);assert.notEqual(replaced.namespace,oldScope);
   active=null;proposalActive=null;assert.equal(get(replaced),null);await h.close();h=await start();
   assert.throws(()=>prepare('reference',()=>active));assert.throws(()=>prepare('proposal',()=>proposalActive));
   retireStagingProfilePreparation(b);assert.equal(get(b),null);assert.equal(calls,0);assert.deepEqual(await ledger(proof),[]);
   return;
  }
  const local=await fresh('Посчитай 15% от 2847 рублей'),localHit=await go(local);
  assert.equal(localHit.s,200,JSON.stringify(localHit.v));assert.equal(localHit.v.result.understandingCalls,0);assert.equal(localHit.v.answer.calculation.metrics.find((m:any)=>m.metricId==='share').value,'42705');
  const scalar=await fresh(local.text+cut+'Посчитай 12% от 1275 рублей'),scalarHit=await go(scalar);assert.equal(scalarHit.s,200,JSON.stringify(scalarHit.v));assert.equal(scalarHit.v.result.understandingCalls,0);
  assert.deepEqual(scalarHit.v.answer.report.sections.map((s:any)=>s.calculation.metrics.find((m:any)=>m.metricId==='share').value),['42705','15300']);
  const complex=await fresh(hidden+cut+local.text),complexHit=await go(complex);assert.equal(complexHit.s,200,JSON.stringify(complexHit.v));assert.equal(complexHit.v.result.understandingCalls,0);
  assert.equal(complexHit.v.answer.report.sections[0].calculation.metrics.find((m:any)=>m.metricId==='formula_money').value,'-1100');
  for(const q of [local,scalar,complex]){assert.deepEqual(await ledger(q),[]);const rows=(await pg.owner.query(`SELECT t.request->'binding' AS binding,r.receipt,
    (SELECT count(*)::int FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2) AS deps,
    (SELECT count(*)::int FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2) AS files
    FROM finance.analyzer_task_request t JOIN finance.assistant_run r USING(user_id) WHERE t.user_id=$1 AND t.id=$2 AND r.request_id=t.id`,[owner.id,q.id])).rows;
   assert.equal(rows.length,1);const row=rows[0];assert.equal(row.binding.deterministicRecognition,'cashneuro-recognition-staging-native-hypothesis/1');assert.deepEqual(row.receipt.calls,[]);assert.equal(row.deps,0);assert.equal(row.files,0);assert.equal(row.receipt.result.staged.execution.metrics.materializations,0);}
  const notHypothetical=await fresh('Сколько я потратил в прошлом месяце?');assert.equal((await go(notHypothetical)).v.code,'ANALYZER_STAGING_NATIVE_ROUTE_UNAVAILABLE');assert.deepEqual(await ledger(notHypothetical),[]);assert.equal(calls,0);
  const ledgerQuestion='Сколько я потратил за январь 2024 года?',unapproved=await fresh(ledgerQuestion);
  assert.equal((await go(unapproved)).v.code,'ANALYZER_STAGING_NATIVE_ROUTE_UNAVAILABLE');assert.deepEqual(await ledger(unapproved),[]);
  h.approve();
  const exactLedger=await fresh(ledgerQuestion),exactTotal=await go(exactLedger);
  assert.equal(exactTotal.s,200,JSON.stringify(exactTotal.v));assert.equal(exactTotal.v.answer.analysis.value,'120001');assert.equal(exactTotal.v.result.understandingCalls,0);assert.deepEqual(await ledger(exactLedger),[]);
  const published=(await pg.owner.query(`SELECT t.request->'binding' AS binding,r.receipt FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id) WHERE t.user_id=$1 AND t.id=$2`,[owner.id,exactLedger.id])).rows[0];
  assert.equal(published.binding.deterministicRecognition,'cashneuro-recognition-staging-attested-ledger/1');assert.deepEqual(published.receipt.calls,[]);
  assert.equal(published.receipt.result.staged.execution.outputs[0].outputs[0].fact.quality,'exact');
  assert.deepEqual(published.receipt.result.ledgerWindows[0].fileIds,january.files);
  const uncertified=await fresh('Сколько я потратил за июль 2024 года?');assert.notEqual((await go(uncertified)).s,200);assert.deepEqual(await ledger(uncertified),[]);assert.equal(calls,0);
  assert.equal((await post('/finance/analyzer-task',exactLedger,other.cookie)).s,403);
  const typed=[
   {question:'Кредит 12000 рублей под 20% на 1 год, дифференцированный платёж.',wrong:'Ставка кредита: 25% годовых',right:'Ставка кредита: 20% годовых',kind:'loan'},
   {question:'Рассчитай необходимый взнос: цель накопления: 120000 рублей; начальный капитал: 0 рублей; ставка накоплений: 0% годовых',wrong:'Срок кредита: 12 месяцев',right:'Срок накопления: 12 месяцев',kind:'savings_goal'},
  ];
  const pending=[] as {ask:Turn;next:Turn;kind:string}[];
  for(const x of typed){
   const ask=await fresh(x.question),a=await go(ask);assert.equal(a.s,200,JSON.stringify(a.v));assert.equal(a.v.answer.mode,'clarification');assert.equal(a.v.result.planDigest,null);assert.equal(a.v.result.understandingCalls,0);
   const wrong={...ask,id:randomUUID(),text:x.wrong};assert.equal((await go(wrong)).v.code,'ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
   assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[owner.id,wrong.id])).rowCount,0);
   assert.deepEqual(await ledger(ask),[]);assert.deepEqual(await ledger(wrong),[]);assert.equal(calls,0);
   const next={...ask,id:randomUUID(),text:x.right};assert.equal((await post('/finance/analyzer-task',next,other.cookie)).s,403);
   pending.push({ask,next,kind:x.kind});
  }
  const attemptedUpgrade=await go({...local,id:randomUUID(),text:typed[0]!.right});assert.equal(attemptedUpgrade.v.code,'ANALYZER_STAGING_NATIVE_ROUTE_UNAVAILABLE');assert.equal(calls,0);
  const one=await fresh(terms),a=await go(one);assert.equal(a.s,200,JSON.stringify({v:a.v,ledger:await ledger(one)}));assert.equal(a.v.result.understandingCalls,1);assert.equal(a.v.answer.calculation.endingMinor,'243800');assert.equal((await ledger(one))[0].units,1);assert.equal(calls,1);
  const mixed=await fresh(hidden+cut+publicClause),b=await go(mixed);assert.equal(b.s,200,JSON.stringify({v:b.v,ledger:await ledger(mixed)}));assert.equal(b.v.result.understandingCalls,1);assert.equal(b.v.answer.report.sections.length,2);assert.equal(b.v.answer.report.sections[1].calculation.metrics.find((m:any)=>m.metricId==='net_result').value,'1750');assert.equal(b.v.answer.report.sections[0].calculation.metrics.find((m:any)=>m.metricId==='formula_money').value,'-1100');assert.equal(calls,2);
  const denied=await fresh(terms);assert.equal((await post('/finance/analyzer-task',denied,cookie,{'x-cashneuro-acceptance-run':'forbidden'})).s,403);assert.deepEqual(await ledger(denied),[]);
  assert.equal((await post('/finance/analyzer-state',{chatId:one.chatId,search:''},other.cookie)).s,403);
  const prior=await ledger(one);await h.close();h=await start();
  const coldLedger=await go(exactLedger);assert.equal(coldLedger.s,200,JSON.stringify(coldLedger.v));assert.equal(coldLedger.v.result.replayed,true);assert.equal(coldLedger.v.answer.analysis.value,'120001');
  const currentLedger=()=>post('/finance/analyzer-state',{chatId:exactLedger.chatId,search:''},cookie);
  assert.equal((await currentLedger()).v.chats.find((c:any)=>c.id===exactLedger.chatId).messages.find((m:any)=>m.id===exactLedger.id).recognitionDisplay.kind,'current_verified');
  for(const {ask,next,kind} of pending){
   const state=()=>post('/finance/analyzer-state',{chatId:ask.chatId,search:''},cookie);
   const s=await state();assert.equal(s.s,200,JSON.stringify(s.v));assert.equal(s.v.chats.find((c:any)=>c.id===ask.chatId).messages.find((m:any)=>m.id===ask.id).recognitionDisplay.kind,'current_verified');
   const a=await go(next);assert.equal(a.s,200,JSON.stringify(a.v));assert.equal(a.v.answer.calculation.kind,kind);assert.equal(a.v.result.understandingCalls,0);
   const done=await state();assert.equal(done.s,200,JSON.stringify(done.v));assert.equal(done.v.chats.find((c:any)=>c.id===ask.chatId).messages.find((m:any)=>m.id===next.id).recognitionDisplay.kind,'current_verified');
   if(kind==='savings_goal')assert.equal(a.v.answer.calculation.metrics.find((m:any)=>m.metricId==='monthly_addition').value,'1000000');
   const replay=await go(next);assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);
   const old=await go({...next,id:randomUUID()});assert.equal(old.s,409);assert.deepEqual(await ledger(next),[]);assert.equal(calls,2);
   assert.equal((await go({...next,text:next.text+'!'})).v.code,'AI_REQUEST_CHANGED');
   const rows=(await pg.owner.query(`SELECT t.request->'binding' AS binding,r.receipt,
    (SELECT count(*)::int FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=t.id) AS deps,
    (SELECT count(*)::int FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=t.id) AS files FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id) WHERE t.user_id=$1 AND t.id=ANY($2::uuid[])`,[owner.id,[ask.id,next.id]])).rows;
   assert.equal(rows.length,2);for(const row of rows){assert.equal(row.binding.deterministicRecognition,'cashneuro-recognition-staging-hypothesis-dialogue/1');assert.deepEqual(row.receipt.calls,[]);assert.equal(row.deps,0);assert.equal(row.files,0);
    const execution=row.receipt.result.staged.execution;if(execution)assert.deepEqual(execution.metrics,{invocations:1,materializations:0});}
  }
  for(const q of [local,scalar,complex]){const n=await go(q);assert.equal(n.s,200,JSON.stringify(n.v));assert.equal(n.v.result.replayed,true);assert.equal(n.v.result.understandingCalls,0);assert.deepEqual(await ledger(q),[]);
   const state=await post('/finance/analyzer-state',{chatId:q.chatId,search:''},cookie);assert.equal(state.s,200,JSON.stringify(state.v));assert.equal(state.v.chats.find((x:any)=>x.id===q.chatId).messages.find((m:any)=>m.id===q.id).recognitionDisplay.kind,'current_verified');}
  const replay=await go(one);assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);assert.equal(replay.v.result.understandingCalls,0);assert.deepEqual(await ledger(one),prior);assert.equal(calls,2);
  const state=await post('/finance/analyzer-state',{chatId:one.chatId,search:''},cookie);assert.equal(state.s,200,JSON.stringify(state.v));assert.equal(state.v.chats.find((x:any)=>x.id===one.chatId).messages.find((m:any)=>m.id===one.id).recognitionDisplay.kind,'current_verified');
  unknown=true;const u=await fresh(terms),miss=await go(u);assert.equal(miss.s,409,JSON.stringify(miss.v));assert.equal(miss.v.code,'ASSISTANT_DELIVERY_UNKNOWN');assert.equal(calls,3);const hold=await ledger(u);assert.equal(hold[0].cs,'unknown');assert.equal(hold[0].units,0);assert.equal((await go(u)).v.code,'ASSISTANT_DELIVERY_UNKNOWN');assert.deepEqual(await ledger(u),hold);assert.equal(calls,3);
  const oldQuestion=await fresh(typed[0]!.question);assert.equal((await go(oldQuestion)).v.answer.mode,'clarification');
  const persisted=async(q:Turn)=>(await pg.owner.query(`SELECT t.request,t.expected,t.reply,r.receipt FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id) WHERE t.user_id=$1 AND t.id=$2`,[owner.id,q.id])).rows[0];
  const beforeNative=await persisted(local),beforeLedger=await persisted(exactLedger),beforeDialogue=await persisted(pending[0]!.next);
  await h.close();h=await start(true);
  for(const q of [local,exactLedger,pending[0]!.next])assert.equal((await go(q)).s,409);
  assert.doesNotMatch(JSON.stringify((await currentLedger()).v),/current_verified|120001/u);
  h.migrate(beforeNative.request.binding);h.migrate(beforeLedger.request.binding);h.migrate(beforeDialogue.request.binding);
  for(const q of [local,exactLedger,pending[0]!.next]){
   const migrated=await go(q);assert.equal(migrated.s,200,JSON.stringify(migrated.v));assert.equal(migrated.v.result.replayed,true);assert.equal(migrated.v.result.understandingCalls,0);assert.deepEqual(await ledger(q),[]);
   const reopened=await post('/finance/analyzer-state',{chatId:q.chatId,search:''},cookie);assert.equal(reopened.v.chats.find((c:any)=>c.id===q.chatId).messages.find((m:any)=>m.id===q.id).recognitionDisplay.kind,'current_verified');
  }
  assert.deepEqual(await persisted(local),beforeNative);assert.deepEqual(await persisted(exactLedger),beforeLedger);assert.deepEqual(await persisted(pending[0]!.next),beforeDialogue);
  assert.equal((await go(oldQuestion)).s,409,'no reopening old pending C06 under compatibility');
  const oldAnswer={...oldQuestion,id:randomUUID(),text:typed[0]!.right};assert.equal((await go(oldAnswer)).s,409);
  assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[owner.id,oldAnswer.id])).rowCount,0);
  assert.equal((await go({...local,text:local.text+'!'})).s,409);
  assert.equal((await go(one)).s,409,'model cost authority may not borrow native receipt migration');
  assert.equal((await pg.owner.query('DELETE FROM finance.statement_source_attestation WHERE user_id=$1 AND file_id=$2',[owner.id,january.emptyFile])).rowCount,1);
  assert.equal((await go(exactLedger)).s,409);assert.doesNotMatch(JSON.stringify((await currentLedger()).v),/current_verified|120001/u);
  const revoked=await fresh(typed[0]!.question);assert.equal((await go(revoked)).v.answer.mode,'clarification');
  await pg.owner.query('DELETE FROM commerce.manual_grant WHERE id=$1',[owner.id+'-grant']);
  const deniedReply={...revoked,id:randomUUID(),text:typed[0]!.right};assert.equal((await go(deniedReply)).s,403);assert.deepEqual(await ledger(deniedReply),[]);assert.equal(calls,3);
  assert.equal(gets,1);assert.equal(kmsCalls,2);assert.equal(seen.length,3);
 }finally{await h.close();}
});
