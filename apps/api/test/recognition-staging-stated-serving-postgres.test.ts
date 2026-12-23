/** Actual stock Fastify/BetterAuth and isolated named finance_staging PG18.
 * Only local injected mocks for provider/KMS; no real source, network or live
 * startup authorization. This exercises the new model-only staged C10 route. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash,generateKeyPairSync,randomBytes,randomUUID,sign} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {Pool} from 'pg';
import {alternativeExamples,alternativeReplies} from './recognition-alternative-c07-examples.ts';
import {privateNativeExamples} from './recognition-private-native-segment-examples.ts';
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
import {recognitionStagingReleaseVersion,releaseContractPins,pinRecognitionStagingRelease,retireRecognitionStagingRelease} from '../src/analyzer-recognition-staging-release.ts';
import {issueRecognitionStagingApplicationRuntime,retireRecognitionStagingApplicationRuntime} from '../src/analyzer-recognition-staging-application-runtime.ts';
import {installStagingStatedCalculatorAuthorities} from '../src/analyzer-recognition-stated-application.ts';
import {nativeSharedMonthlyAiCostVersion} from '../src/analyzer-native-shared-monthly-cost.ts';
import {recognitionContract} from '../src/analyzer-recognition-dispatch.ts';
import {recognitionWire,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {completionEndpoints} from '../src/benchmark-transport.ts';
const origin='https://test.cashneuro.ru',apiOrigin='https://api.test.cashneuro.ru',model='openai/gpt-oss-120b';
const terms='Вклад: сумма 2300 рублей; ставка 12% годовых; срок 6 месяцев; капитализация нет. Что получится?';
const reply={action:'compute',subject:'deposit',operation:'deposit_projection',parameters:{'deposit.principal':'230000','deposit.annualRate':'12','deposit.months':'6','deposit.capitalization':false}};
const hidden=privateNativeExamples[0]![1],publicClause=alternativeExamples[0]![1].replace(/^Рассчитай /u,'')+'. Что получится?';
const cut='; отдельно: ';

test('staged single and private-local pair via actual stock C10, actual local SQL, mocked provider, no legacy fallback', {timeout:180000}, async t=>{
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
 let gets=0,calls=0,unknown=false;const seen:string[]=[];
 const provider=await createStagingAssistantProvider(stagePool,settings,async(url,o)=>{
  if(o?.method==='GET'&&String(url).endsWith('/models')){gets++;return Response.json({data:[metadata]});}
  assert.equal(String(url),completionEndpoints.cloud);assert.equal(o?.method,'POST');assert.equal(o?.redirect,'error');assert.equal((o?.headers as Record<string,string>).authorization,'Bearer '+settings.apiKey);
  const body=String(o?.body),request=JSON.parse(body),payload=JSON.parse(request.messages[1].content);seen.push(body);calls++;
  assert.equal(request.n,1);assert.deepEqual(payload.context,[]);assert.ok(payload.original===terms||payload.original===publicClause);
  for(const secret of [owner.id,generation!,foreign.id,'Личный исходный остаток','4,25 рубля','-6,75 рубля'])assert.ok(!body.includes(secret));
  const hold=(await pg.owner.query(`SELECT c.quoted_input_tokens,c.quoted_output_tokens,r.state,r.usage_state,c.state AS cs FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step) WHERE c.user_id=$1 AND c.state='reserved'`,[owner.id])).rows;
  assert.equal(hold.length,1);assert.deepEqual(hold[0],{quoted_input_tokens:Buffer.byteLength(body)+64,quoted_output_tokens:1200,state:'sent',usage_state:'unknown',cs:'reserved'});
  if(unknown)throw Error('SYNTHETIC_DELIVERY_UNKNOWN');
  return Response.json({model,usage:{prompt_tokens:500,completion_tokens:58,total_tokens:558},choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify({tasks:[payload.original===terms?reply:alternativeReplies.deposit_net]})}}]});
 },sourceSha256);
 const archive=openOperatorStatementArchive({sourceBank:'tbank',profileId:'staged-only-fixture',verifierId:'independent-stage-fixture',keyId:'fixture-key-1',hash:'8'.repeat(64),authority:'trusted_declaration_reader',sourceZone:'Europe/Moscow',tzdb:process.versions.tz!},randomBytes(32));
 t.after(()=>retireOperatorStatementArchive(archive));
 const cert={contract:recognitionContract,primaryProfileId:'staged-fixture-financial',revision:'staged-fixture/1',provider:'cloud' as const,endpoint:completionEndpoints.cloud,model,counterId:'certified-local-fixture',templateHash:'b'.repeat(64),deploymentScope:'staging',pathMaxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,maxRequestBytes:recognitionWire.bytePolicy.semanticMaxRequestBytes,contextLimit:131072,outputLimit:1200,p95Ms:1000,timeoutMs:10000,features:[],price:cost.price};
 const permit={version:recognitionStagingReleaseVersion,realm,database:'finance_staging',apiOrigin,webOrigin:origin,release:artifact,databaseIdentity:{...db,connectionPort},providerBinding:recognitionDigest(provider.binding as any),modelMetadataSha256,archiveBinding:operatorStatementArchiveBinding(archive),pins:releaseContractPins,certificate:cert,counter:{method:'certified_utf8_upper_local/1',maxTokensPerByte:1,fixedTokens:64,evidenceSha256:'e'.repeat(64)},cost,owners:[owner],permitId:'stage-fixture-only-1',notBefore:freshAt,expiresAt:until,modelPolicy:'one_certified_interpretation',sourcePolicy:'independent_signed_archive_only',ownerCostPolicy:nativeSharedMonthlyAiCostVersion,fallback:'deny_unproved'};
 const keys=generateKeyPairSync('ed25519'),payload=JSON.stringify(permit),signature=sign(null,Buffer.from(payload),keys.privateKey).toString('hex');
 const issuePin=()=>pinRecognitionStagingRelease({payload,signature,operatorPublicKey:keys.publicKey,artifact,database:'finance_staging',apiOrigin,webOrigin:origin,pool:stagePool,provider,archive});
 const config:Config={profile:'finance',environment:'staging',pool:stagePool,origin,baseURL:apiOrigin,assistantProvider:provider,authSecret:randomBytes(40).toString('hex'),wrappingKey:kms.bytes,kmsKey:kms};
 await assert.rejects(createServer(config),/ANALYZER_RECOGNITION_STAGING_ACTIVATION_BLOCKED/);
 async function start(){const pin=issuePin(),runtime=await issueRecognitionStagingApplicationRuntime(config,pin,provider,archive,owner.id);installStagingStatedCalculatorAuthorities(runtime,stagePool,owner.id);
  const server=await createServer(config,undefined,undefined,runtime);return {server,close:async()=>{try{await server.close();}finally{retireRecognitionStagingApplicationRuntime(runtime);retireRecognitionStagingRelease(pin);}}};}
 let h=await start();try{
  async function post(url:string,payload:object,cookie='',headers:Record<string,string>={}){const r=await h.server.fastify.inject({method:'POST',url,payload,headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{}),...headers}});return {s:r.statusCode,v:r.json(),cookie:r.cookies.map(c=>c.name+'='+c.value).join('; ')};}
  const login=await post('/auth/sign-in/email',{email:owner.email,password}),other=await post('/auth/sign-in/email',{email:foreign.email,password});assert.equal(login.s,200,JSON.stringify(login.v));assert.equal(other.s,200,JSON.stringify(other.v));
  const cookie=login.cookie,c=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},cookie);assert.equal(c.s,200,JSON.stringify(c.v));
  async function fresh(text:string){const chatId=randomUUID(),r=await post('/finance/analyzer-chat',{id:chatId,create:true},cookie);assert.equal(r.s,200,JSON.stringify(r.v));return {id:randomUUID(),chatId,chatEpoch:r.v.chatEpoch,generation,globalRevision:c.v.revision,text};}
  type Turn=Awaited<ReturnType<typeof fresh>>;const go=(q:Turn)=>post('/finance/analyzer-task',q,cookie);
  const ledger=async(q:Turn)=>(await pg.owner.query(`SELECT r.step,r.state,r.usage_state,c.state AS cs,c.quoted_input_tokens,c.quoted_output_tokens,c.settled_atoms::text AS spent,(SELECT count(*)::int FROM commerce.analyzer_usage u WHERE u.user_id=r.user_id AND u.request_id=r.request_id) AS units FROM commerce.analyzer_request r JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step) WHERE r.user_id=$1 AND r.request_id=$2`,[owner.id,q.id])).rows;
  const local=await fresh('Посчитай 15% от 2847 рублей');assert.equal((await go(local)).v.code,'ANALYZER_STAGING_NATIVE_ROUTE_UNAVAILABLE');assert.deepEqual(await ledger(local),[]);assert.equal(calls,0);
  const one=await fresh(terms),a=await go(one);assert.equal(a.s,200,JSON.stringify({v:a.v,ledger:await ledger(one)}));assert.equal(a.v.result.understandingCalls,1);assert.equal(a.v.answer.calculation.endingMinor,'243800');assert.equal((await ledger(one))[0].units,1);assert.equal(calls,1);
  const mixed=await fresh(hidden+cut+publicClause),b=await go(mixed);assert.equal(b.s,200,JSON.stringify({v:b.v,ledger:await ledger(mixed)}));assert.equal(b.v.result.understandingCalls,1);assert.equal(b.v.answer.report.sections.length,2);assert.equal(b.v.answer.report.sections[1].calculation.metrics.find((m:any)=>m.metricId==='net_result').value,'1750');assert.equal(b.v.answer.report.sections[0].calculation.metrics.find((m:any)=>m.metricId==='formula_money').value,'-1100');assert.equal(calls,2);
  const denied=await fresh(terms);assert.equal((await post('/finance/analyzer-task',denied,cookie,{'x-cashneuro-acceptance-run':'forbidden'})).s,403);assert.deepEqual(await ledger(denied),[]);
  assert.equal((await post('/finance/analyzer-state',{chatId:one.chatId,search:''},other.cookie)).s,403);
  const prior=await ledger(one);await h.close();h=await start();const replay=await go(one);assert.equal(replay.s,200,JSON.stringify(replay.v));assert.equal(replay.v.result.replayed,true);assert.equal(replay.v.result.understandingCalls,0);assert.deepEqual(await ledger(one),prior);assert.equal(calls,2);
  const state=await post('/finance/analyzer-state',{chatId:one.chatId,search:''},cookie);assert.equal(state.s,200,JSON.stringify(state.v));assert.equal(state.v.chats.find((x:any)=>x.id===one.chatId).messages.find((m:any)=>m.id===one.id).recognitionDisplay.kind,'current_verified');
  unknown=true;const u=await fresh(terms),miss=await go(u);assert.equal(miss.s,409,JSON.stringify(miss.v));assert.equal(miss.v.code,'ASSISTANT_DELIVERY_UNKNOWN');assert.equal(calls,3);const hold=await ledger(u);assert.equal(hold[0].cs,'unknown');assert.equal(hold[0].units,0);assert.equal((await go(u)).v.code,'ASSISTANT_DELIVERY_UNKNOWN');assert.deepEqual(await ledger(u),hold);assert.equal(calls,3);
  assert.equal(gets,1);assert.equal(kmsCalls,2);assert.equal(seen.length,3);
 }finally{await h.close();}
});
