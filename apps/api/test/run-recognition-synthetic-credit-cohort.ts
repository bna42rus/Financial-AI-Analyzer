import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {lstatSync,realpathSync} from 'node:fs';
import {request} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {inspectRecognitionCandidate} from '../../../scripts/check-recognition-release-preflight.mjs';
import {isDeepStrictEqual as same} from 'node:util';
import {Pool} from 'pg';
import type {PoolClient} from 'pg';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {hashPassword} from '../src/crypto.ts';
import {prepareFinance} from '../src/finance.ts';
import {seedAnalyzerCreditLedger} from '../src/analyzer-standard-ledger.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import type {RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {issueSyntheticRecognitionCandidateRuntime,recognitionDeterministicRequestBinding,recognitionSyntheticCandidateVersion,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {inspectSyntheticCandidateArtifact} from '../src/analyzer-recognition-synthetic-candidate-policy.ts';
import {inspectSyntheticCreditDataset,syntheticCreditDatasetId} from '../src/analyzer-recognition-synthetic-credit-dataset.ts';
import {readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import {public10aReadEffectsPolicy} from './recognition-public-10a-effects.ts';
import {readSyntheticCreditCohorts,readSyntheticCreditRunArguments,scoreSyntheticCreditTurn} from './recognition-synthetic-credit-cohort.ts';
import type {CreditObservedRoute} from './recognition-synthetic-credit-cohort.ts';
import {postgresFixture} from './postgres.ts';

const loopback='127.0.0.1',origin='http://127.0.0.1:3100';
const metadata={version:'cashneuro-synthetic-credit-public-dev/1',transport:'LOOPBACK_HTTP_TCP_AND_DISPOSABLE_PG18',
 acceptance10A:'NOT_RUN',releaseAdmission:'BLOCKED',independent10B:'NOT_ACCESSED',paidCalls:0,providerCalls:0} as const;
const fail=(reason:string):never=>{throw Error('SYNTHETIC_CREDIT_COHORT_'+reason);};
function guard(v:unknown,reason:string):asserts v{if(!v)fail(reason);}
const protectedRelations=[...new Set([...public10aReadEffectsPolicy.alwaysProtect,'finance.observation_account','finance.observation_counterparty',
 'finance.observation_peer_account','finance.payment_plan_series','finance.payment_plan_exception'])].sort();
const snapshotSql=(names:readonly string[])=>names.map(name=>{
 guard(/^(?:finance|commerce)\.[a-z][a-z0-9_]*$/u.test(name),'BAD_EFFECT_RELATION');
 const table=name.split('.').map(part=>'"'+part+'"').join('.');
 return `SELECT '${name}' AS relation,coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text COLLATE "C"),'[]')::text AS data FROM ${table} t`;
}).join(' UNION ALL ')+' ORDER BY relation';
const noBusinessMutationSql=snapshotSql(protectedRelations);
const browserPreparationSql=snapshotSql(protectedRelations.filter(t=>!['finance.analyzer_globals','finance.analyzer_global_change'].includes(t)));
export async function syntheticCreditProtectedState(pg:Disposable,scope:'strict'|'browser-neutral-context'='strict'){
 return recognitionDigest((await pg.owner.query(scope==='strict'?noBusinessMutationSql:browserPreparationSql)).rows);
}
const chargeTables=['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'];
type Disposable=Awaited<ReturnType<typeof postgresFixture>>;
export async function isolatedSyntheticCreditPostgres(profile:'diagnostic'|'scram-wave'='diagnostic'){
 const url=process.env.SECURITY_TEST_DATABASE_URL??'',wave=profile==='scram-wave';
 const expected=wave?process.env.WAVE_DATA:undefined;
 guard(wave?/^postgresql:\/\/postgres:[a-f0-9]{48}@127\.0\.0\.1:56[0-9]{3}\/postgres$(?![\s\S])/u.test(url)&&
   /^\/tmp\/cashneuro-offline-work\.[A-Za-z0-9]{8}\/data$(?![\s\S])/u.test(expected??''):
   /^postgresql:\/\/postgres@127\.0\.0\.1:(?:55432|56[0-9]{3})\/postgres$(?![\s\S])/u.test(url),'ISOLATED_PG_REQUIRED');
 const pool=new Pool({connectionString:url,max:1,connectionTimeoutMillis:3000});
 try{
  const {rows:[r]}=await pool.query(`SELECT current_setting('data_directory') AS data,current_setting('listen_addresses') AS listen,
   current_setting('unix_socket_directories') AS sockets,current_setting('server_version_num') AS version,
   current_database() AS database,session_user AS actor,host(inet_server_addr()) AS ip,
   (SELECT count(*)::int FROM pg_database WHERE datname NOT IN ('template0','template1','postgres')) AS extras,
   (SELECT count(*)::int FROM pg_roles WHERE rolname IN ('finance_api','control_api','mail_finance','mail_control','analyzer_erasure_writer')) AS existing`);
  guard(r&&(wave?r.data===expected:/^\/tmp\/cn-pg(?:-ci)?\.[A-Za-z0-9]{8}\/data$/u.test(r.data))&&realpathSync(r.data)===r.data,'ISOLATED_PG_REQUIRED');
  const stat=lstatSync(r.data);
  guard(stat.isDirectory()&&stat.uid===process.getuid?.()&&(stat.mode&0o077)===0&&r.listen===loopback&&r.sockets===''&&
   /^18[0-9]{4}$/u.test(r.version)&&r.extras===0&&r.existing===0&&r.database==='postgres'&&r.actor==='postgres'&&r.ip===loopback,'ISOLATED_PG_REQUIRED');
  if(wave){
   const {rows:[methods]}=await pool.query(`SELECT bool_and(error IS NULL AND auth_method='scram-sha-256') AS scram,
     count(*) FILTER (WHERE type='host' AND address='127.0.0.1' AND netmask='255.255.255.255')::int AS loopback_rules
     FROM pg_hba_file_rules`);
   guard(methods?.scram===true&&methods.loopback_rules>0,'ISOLATED_PG_REQUIRED');
  }
 }catch{fail('ISOLATED_PG_REQUIRED');}finally{await pool.end();}
}
type Call=Readonly<{status:number;body:any;cookies:string}>;
function call(port:number,path:string,payload:object,cookie?:string):Promise<Call>{
 return new Promise((resolve,reject)=>{
  const body=JSON.stringify(payload);
  const r=request({host:loopback,port,path,method:'POST',agent:false,timeout:15000,
   headers:{origin,'content-type':'application/json','content-length':Buffer.byteLength(body),...(cookie?{cookie}:{})}},reply=>{
    if(reply.socket.remoteAddress!==loopback||reply.socket.remotePort!==port)return r.destroy(Error('SYNTHETIC_CREDIT_COHORT_TCP_PEER_INVALID'));
    const chunks:Buffer[]=[];let n=0;
    reply.on('data',(c:Buffer)=>{n+=c.length;if(n>1_048_576)r.destroy(Error('SYNTHETIC_CREDIT_COHORT_HTTP_BODY_LIMIT'));else chunks.push(c);});
    reply.once('error',reject);reply.once('end',()=>{try{resolve({status:reply.statusCode??0,body:JSON.parse(Buffer.concat(chunks).toString('utf8')),
      cookies:(reply.headers['set-cookie']??[]).map(c=>c.split(';',1)[0]).join('; ')});}catch{reject(Error('SYNTHETIC_CREDIT_COHORT_HTTP_JSON'));}});
   });
  r.once('timeout',()=>r.destroy(Error('SYNTHETIC_CREDIT_COHORT_TCP_TIMEOUT')));r.once('error',reject);r.end(body);
 });
}
export async function withinSyntheticCreditActor<T>(pg:Disposable,actor:string,fn:(db:PoolClient)=>Promise<T>){
 const db=await pg.finance.connect();try{
  await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true)",[actor]);
  const out=await fn(db);await db.query('COMMIT');return out;
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
export async function seedSyntheticCreditActor(pg:Disposable){
 const id='synthetic-recognition-candidate-'+randomUUID(),email=id+'@example.test',password=randomBytes(24).toString('hex')+'!Aa';
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Public synthetic S-C',$2,true,now(),now())",[id,email]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[id+'-login',id,await hashPassword(password)]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[id]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
    SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id]);
 await pg.owner.query(`INSERT INTO commerce.manual_grant(id,email,term,access_type,quota_policy,reason,creator,state,user_id,activated_at)
    VALUES($1,$2,'{}','Paid','{"source":"override","limit":25}','Public synthetic fixture','synthetic-test','active',$3,clock_timestamp())`,[id+'-grant',email,id]);
 return withinSyntheticCreditActor(pg,id,async db=>{
  await prepareFinance(db,id);await db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')",[id]);
  const labels=await seedAnalyzerCreditLedger(db,id);
  const {rows:identities}=await db.query<{accountId:string;transactionId:string;observationId:string;components:{principal:string;interest:string;fee:string}}>(`SELECT a.id AS "accountId",t.id AS "transactionId",o.id AS "observationId",
    (SELECT jsonb_object_agg(c.type,c.id) FROM finance.component c WHERE c.user_id=t.user_id AND c.transaction_id=t.id) AS components
    FROM finance.transaction t JOIN finance.source_observation o ON (o.user_id,o.id)=(t.user_id,t.source_observation_id)
    JOIN finance.account a ON (a.user_id,a.id)=(o.user_id,o.account_id)
    WHERE t.user_id=$1 AND t.id IN ($2::uuid,$3::uuid) ORDER BY a.bank_id DESC`,[id,labels.get(1),labels.get(2)]);
  guard(identities.length===2,'SEED_INVALID');
  const digest=await inspectSyntheticCreditDataset(db,id,identities);
  guard(digest,'SEED_INVALID');
  const {rows:[basis]}=await db.query<{generation:string;dataRevision:string;accessRevision:string;database:string;port:number}>(`SELECT w.generation,w.revision::text AS "dataRevision",s.epoch::text AS "accessRevision",
    current_database() AS database,inet_server_port() AS port FROM finance.workspace w JOIN identity.security_state s USING(user_id) WHERE w.user_id=$1`,[id]);
  guard(basis,'SEED_INVALID');
  return {id,email,password,labels,owner:{id,generation:basis.generation,dataRevision:basis.dataRevision,accessRevision:basis.accessRevision},
   database:{name:basis.database,port:basis.port},dataset:{id:syntheticCreditDatasetId,identities,snapshotSha256:digest}};
 });
}
type Input=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
function bookmark(expected:{checkpointHead?:string|null;checkpointMac:string|null},prior:RecognitionCheckpoint|null){
 if(!expected.checkpointHead&&!expected.checkpointMac)return prior?'PRIOR_NOT_CONSUMED':'FIRST_TURN';
 return prior&&expected.checkpointHead===prior.head&&expected.checkpointMac===prior.mac?'PREVIOUS_SIGNED_HEAD_BOUND':fail('UNEXPECTED_CONTEXT_PARENT');
}
async function main(args:string[]){
 const {revision,keys,approvedPackage}=readSyntheticCreditRunArguments(args);
 const fixtures=await readSyntheticCreditCohorts(keys);
 const artifact=await inspectSyntheticCandidateArtifact();guard(artifact.revision===revision,'EXACT_TARGET_REQUIRED');
 const checkedPreflight=async()=>{
  guard(approvedPackage,'APPROVED_PACKAGE_REQUIRED');
  const report=await inspectRecognitionCandidate({expectedSha:revision,approvedPackage});
  guard(report.package.status==='match','APPROVED_PACKAGE_REQUIRED');
  guard(report.git.expectedMatch&&report.git.clean&&report.git.tree===artifact.tree&&
    report.contractPins.length===6&&report.contractPins.every((p:{matches:boolean})=>p.matches), 'PREFLIGHT_IDENTITY_MISMATCH');
  guard(report.decision==='BLOCKED'&&report.deploymentAuthorized===false&&report.deployed===false&&report.paidCalls===0&&
    report.blockers.includes('OWNER_DEPLOYMENT_APPROVAL_NOT_ATTESTED')&&report.blockers.includes('INDEPENDENT_10B_NOT_ATTESTED'), 'PREFLIGHT_SCOPE_MISMATCH');
  return report;
 };
 const preflight=approvedPackage?await checkedPreflight():undefined;
 await isolatedSyntheticCreditPostgres(preflight?'scram-wave':'diagnostic');const pg=await postgresFixture();
 let server:Awaited<ReturnType<typeof createServer>>|undefined;
 let runtime:Awaited<ReturnType<typeof issueSyntheticRecognitionCandidateRuntime>>|undefined;
 try{
  const home=await seedSyntheticCreditActor(pg),foreign=await seedSyntheticCreditActor(pg);
  guard(home.dataset.identities.every(a=>foreign.dataset.identities.every(b=>a.transactionId!==b.transactionId&&a.observationId!==b.observationId)),'SYNTHETIC_ACTOR_ISOLATION');
  const cfg:Config=Object.freeze({profile:'finance',pool:pg.finance,environment:'test',baseURL:origin,origin,wrappingKey:randomBytes(32),authSecret:randomBytes(32).toString('hex')});
  runtime=await issueSyntheticRecognitionCandidateRuntime(cfg,{version:recognitionSyntheticCandidateVersion,policy:'synthetic_approved_s_c_credit_only',
   modelPolicy:'disabled',artifact,database:home.database,owner:home.owner,dataset:home.dataset,permitId:randomUUID(),validUntilMs:Date.now()+240000});
  const binding=recognitionDeterministicRequestBinding(runtime);
  const listen=async(app:Awaited<ReturnType<typeof createServer>>)=>{
   await app.fastify.listen({host:loopback,port:0});
   const addr=app.fastify.server.address();guard(addr&&typeof addr==='object'&&addr.address===loopback,'TCP_REQUIRED');
   return (path:string,body:object,auth?:string)=>call(addr.port,path,body,auth);
  };
  server=await createServer(cfg,undefined,runtime);const post=await listen(server);
  async function login(person:Awaited<ReturnType<typeof seedSyntheticCreditActor>>){
   const r=await post('/auth/sign-in/email',{email:person.email,password:person.password});guard(r.status===200&&r.cookies,'AUTH_FAILED');return r.cookies;
  }
  const auth=await login(home),otherAuth=await login(foreign);
  const context=await post('/finance/analyzer-context',{generation:home.owner.generation},auth);
  guard(context.status===200&&context.body.revision===0&&context.body.filter&&Object.keys(context.body.filter).length===0,'NEUTRAL_SCOPE_REQUIRED');
  const protectedHash=()=>syntheticCreditProtectedState(pg);
  const baseline=await protectedHash();
  const sameEffects=async()=>guard(await protectedHash()===baseline,'PROTECTED_STATE_CHANGED');
  const noCharge=async()=>{for(const t of chargeTables)guard((await pg.owner.query('SELECT 1 FROM '+t+' LIMIT 1')).rowCount===0,'COMMERCIAL_EFFECT');};
  const assertedRows=[];
  let foreignDenied=0;
  for(const cohort of fixtures)for(const scenario of cohort.scenarios){
   const g=await post('/finance/analyzer-chat',{id:randomUUID(),create:true},auth);
   guard(g.status===200&&typeof g.body.id==='string'&&typeof g.body.chatEpoch==='string','CHAT_REQUIRED');
   const scope={ownerId:home.id,chatId:g.body.id as string,chatEpoch:g.body.chatEpoch as string,generation:home.owner.generation};
   let head:RecognitionCheckpoint|null=null,held=false;
   for(const [i,t] of scenario.turns.entries()){
    const ref={cohort:cohort.id,caseId:scenario.id,links:scenario.links,turn:i+1};
    const unknownSelection=t.selection?'NOT_EVALUATED':'NOT_DECLARED';
    if(held){assertedRows.push({...ref,...scoreSyntheticCreditTurn(t,'NOT_RUN_PREDECESSOR'),actualContributorCount:null,originalSelection:unknownSelection,prior:null});continue;}
    const input:Input={id:randomUUID(),chatId:scope.chatId,chatEpoch:scope.chatEpoch,generation:scope.generation,globalRevision:0,text:t.text};
    guard(same(await withinSyntheticCreditActor(pg,home.id,db=>readCandidateDialogueHead(db,scope)),head),'UNEXPECTED_CONTEXT_HEAD');
    if(i===0){
     const outsider=await post('/finance/analyzer-task',input,otherAuth);
     guard(outsider.status===403&&!outsider.body.answer&&!outsider.body.result,'CROSS_ACTOR_NOT_DENIED');foreignDenied++;
     guard((await pg.owner.query('SELECT 1 FROM finance.analyzer_task_request WHERE id=$1',[input.id])).rowCount===0,'CROSS_ACTOR_REQUEST_WRITTEN');
    }
    const response=await post('/finance/analyzer-task',input,auth);await sameEffects();await noCharge();
    if(response.status!==200){
     guard(same(await withinSyntheticCreditActor(pg,home.id,db=>readCandidateDialogueHead(db,scope)),head),'REFUSAL_CHANGED_HEAD');
     assertedRows.push({...ref,...scoreSyntheticCreditTurn(t,'HTTP_REFUSED',response),actualContributorCount:null,originalSelection:unknownSelection,prior:null});held=true;continue;
    }
    guard(response.body?.id===input.id&&response.body.result?.understandingCalls===0&&response.body.result?.replayed===false,'HTTP_RESPONSE_UNBOUND');
    const prev:RecognitionCheckpoint|null=head;
    const data=await withinSyntheticCreditActor(pg,home.id,async db=>{
     const current=await readCandidateDialogueHead(db,scope);
     if(!current||current.head!==input.id){
      guard(response.body.result.planDigest===null&&same(current,prev),'UNSIGNED_RESPONSE_HEAD_MISMATCH');return null;
     }
     const reader=recognitionPublicationReader(scope,cfg.wrappingKey,undefined,undefined,undefined,true,true,true,undefined,undefined,true,binding);
     const proof=await reader.readPublicationHead(db,current);
     guard(proof&&same(proof.stored.reply,response.body)&&proof.recordedSourceDigest===recognitionDigest(input.text)&&
      proof.stored.reply.result.planDigest===proof.stored.staged.planDigest,'SIGNED_PUBLICATION_MISMATCH');
     await reader.guardGlobal(db,proof.expected,proof.inputGlobal);
     const sources=(await db.query<{id:string}>('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id',[home.id,input.id])).rows.map(r=>r.id);
     guard(sources.every(id=>[...home.labels.values()].includes(id)&&![...foreign.labels.values()].includes(id)),'FOREIGN_SOURCE_DISCLOSED');
     const statements=(await db.query('SELECT 1 FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[home.id,input.id])).rowCount;
     guard(statements===0,'UNAUTHORIZED_STATEMENT_CLAIM');
     const e=proof.stored.staged.execution,prior=bookmark(proof.expected,prev);
     if(e?.status==='ok'||e?.status==='partial')guard(proof.currentLedgerWindowPolicy&&proof.currentPeriodComparisonPolicy,'CURRENT_SOURCE_POLICY_DENIED');
     return {current,prior,sources,execution:e?.status??null};
    });
    let route:CreditObservedRoute='HTTP_WITHOUT_FRESH_SIGNED_HEAD';
    if(data){
     head=data.current;
     route=data.execution==='ok'||data.execution==='partial'?'SIGNED_LOCAL_RESULT':data.execution==='unavailable'?'SIGNED_LOCAL_UNAVAILABLE':'SIGNED_PLANLESS';
    }
    const expectedSelection=t.selection?.map(n=>home.labels.get(n)??fail('ORIGINAL_SELECTION_LABEL_MISSING')).sort();
    const dependent=cohort.id==='credit-ledger-accounting-modes'&&scenario.id==='loan-modes-conversational'&&i>0;
    const compatiblePrior=!dependent||data?.prior==='PREVIOUS_SIGNED_HEAD_BOUND';
    const scoringRoute=compatiblePrior?route:'HTTP_WITHOUT_FRESH_SIGNED_HEAD';
    const originalSelection=expectedSelection?(data&&scoringRoute==='SIGNED_LOCAL_RESULT'?
     (same(data.sources,expectedSelection)?'MATCH':'MISMATCH'):'NOT_EVALUATED'):'NOT_DECLARED';
    assertedRows.push({...ref,...scoreSyntheticCreditTurn(t,scoringRoute,response),observedRoute:route,actualContributorCount:data?.sources.length??null,
     originalSelection,prior:data?.prior??null,requiredPreviousHeadMatched:dependent?compatiblePrior:null});
    if(route!=='SIGNED_LOCAL_RESULT'||!compatiblePrior)held=true;
   }
  }
  let rehearsal;
  if(preflight){
   const {rows:[database]}=await withinSyntheticCreditActor(pg,home.id,db=>db.query(`SELECT current_database() AS name,
     inet_server_port() AS port,current_setting('server_version_num') AS version, current_user AS role,session_user,
     current_setting('app.user_id') AS owner,host(inet_server_addr()) AS server,host(inet_client_addr()) AS client,
     current_setting('server_encoding') AS encoding`));
   guard(database&&database.name===home.database.name&&database.port===home.database.port&&database.owner===home.id&&
    database.role==='finance_api'&&database.session_user===database.role&&database.server===loopback&&database.client===loopback&&
    /^18[0-9]{4}$/u.test(database.version)&&database.encoding==='UTF8','REHEARSAL_DB_SCOPE_MISMATCH');
   const g=await post('/finance/analyzer-chat',{id:randomUUID(),create:true},auth);
   guard(g.status===200&&typeof g.body.id==='string'&&typeof g.body.chatEpoch==='string','CHAT_REQUIRED');
   const scope={ownerId:home.id,chatId:g.body.id as string,chatEpoch:g.body.chatEpoch as string,generation:home.owner.generation};
   const input:Input={id:randomUUID(),chatId:scope.chatId,chatEpoch:scope.chatEpoch,generation:scope.generation,globalRevision:0,
    text:'Покажи выплаты по кредиту за октябрь 2026'};
   const task='/finance/analyzer-task',state='/finance/analyzer-state',selection={chatId:input.chatId};
   const refusal=(r:Call,status:number,reason:string)=>guard(r.status===status&&!r.body.answer&&!r.body.result&&!r.body.chats,reason);
   refusal(await post(task,input,otherAuth),403,'REHEARSAL_FOREIGN_TASK_NOT_DENIED');
   refusal(await post(state,selection,otherAuth),403,'REHEARSAL_FOREIGN_STATE_NOT_DENIED');
   const opened=await post(task,input,auth);
   guard(opened.status===200&&opened.body.id===input.id&&opened.body.result?.status==='partial'&&opened.body.result.understandingCalls===0&&
    opened.body.answer?.query?.metric==='loan_payments'&&opened.body.answer?.analysis?.value!==undefined,'REHEARSAL_LOCAL_RESULT_NOT_ISSUED');
   const activeHead=await withinSyntheticCreditActor(pg,home.id,async db=>{
    const head=await readCandidateDialogueHead(db,scope);guard(head?.head===input.id,'REHEARSAL_HEAD_NOT_CURRENT');
    const reader=recognitionPublicationReader(scope,cfg.wrappingKey,undefined,undefined,undefined,true,true,true,undefined,undefined,true,binding);
    const proof=await reader.readPublicationHead(db,head);
    guard(proof&&same(proof.stored.reply,opened.body)&&proof.recordedSourceDigest===recognitionDigest(input.text)&&
     proof.currentLedgerWindowPolicy&&proof.currentPeriodComparisonPolicy,'REHEARSAL_HEAD_NOT_VERIFIED');
    await reader.guardGlobal(db,proof.expected,proof.inputGlobal);return head;
   });
   const replay=await post(task,input,auth);
   guard(replay.status===200&&replay.body.result?.replayed===true&&same(replay.body.answer,opened.body.answer),'REHEARSAL_ACTIVE_REPLAY_MISMATCH');
   const unrelated=await post('/finance/analyzer-chat',{id:randomUUID(),create:true},auth);
   guard(unrelated.status===200&&typeof unrelated.body.id==='string'&&typeof unrelated.body.chatEpoch==='string'&&unrelated.body.id!==input.chatId,'CHAT_REQUIRED');
   const missing={...input,id:randomUUID(),chatId:unrelated.body.id,chatEpoch:unrelated.body.chatEpoch,text:'Покажи выплаты по кредиту за ноябрь 2026'};
   const unproved=await post(task,missing,auth);
   guard(unproved.status===200&&unproved.body.result?.status==='unavailable'&&unproved.body.result.understandingCalls===0&&
    !unproved.body.answer?.analysis,'REHEARSAL_UNPROVED_RESULT_EXPOSED');
   const before=await withinSyntheticCreditActor(pg,home.id,db=>readCandidateDialogueHead(db,scope));
   guard(same(before,activeHead),'REHEARSAL_HEAD_NOT_CURRENT');
   const journal=async()=>recognitionDigest((await pg.owner.query(`SELECT to_jsonb(q) AS claim,to_jsonb(a) AS run,to_jsonb(m) AS message
     FROM finance.analyzer_task_request q JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(q.user_id,q.id)
     JOIN finance.analyzer_message m ON (m.user_id,m.id)=(q.user_id,q.id) WHERE q.user_id=$1 AND q.id=$2`,[home.id,input.id])).rows);
   const beforeJournal=await journal();guard(beforeJournal!==recognitionDigest([]),'REHEARSAL_JOURNAL_NOT_ISSUED');
   retireRecognitionDeterministicRuntime(runtime);runtime=undefined;
   const fresh={...input,id:randomUUID()};
   refusal(await post(task,fresh,auth),503,'REHEARSAL_RETIRED_NEW_TASK_NOT_DENIED');
   refusal(await post(task,input,auth),503,'REHEARSAL_RETIRED_REPLAY_NOT_DENIED');
   refusal(await post(state,selection,auth),503,'REHEARSAL_RETIRED_TRANSCRIPT_NOT_DENIED');
   await server.close();server=await createServer(cfg);const off=await listen(server);
   refusal(await off(task,input,auth),503,'REHEARSAL_ORDINARY_RESTART_TASK_NOT_DENIED');
   const hidden=await off(state,selection,auth),saved=hidden.body?.chats?.find((c:{id:string})=>c.id===input.chatId)?.messages.find((m:{id:string})=>m.id===input.id);
   guard(hidden.status===200&&saved?.recognitionDisplay?.kind==='historical_unavailable'&&saved?.answer?.mode==='unavailable'&&
    Object.keys(saved.answer).sort().join(',')==='mode,registryVersion,text','REHEARSAL_ORDINARY_RESTART_VALUE_EXPOSED');
   guard(beforeJournal===await journal()&&same(before,await withinSyntheticCreditActor(pg,home.id,db=>readCandidateDialogueHead(db,scope)))&&
    (await pg.owner.query('SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[home.id,fresh.id])).rowCount===0,
    'REHEARSAL_REFUSAL_CHANGED_HEAD');
   guard(same(preflight,await checkedPreflight()),'REHEARSAL_PREFLIGHT_CHANGED');
   const repo=new URL('../../../',import.meta.url), sha256=async(file:string)=>createHash('sha256').update(await readFile(new URL(file,repo))).digest('hex');
   const migrationsTree=execFileSync('git',['--no-optional-locks','rev-parse',artifact.revision+':packages/database/migrations'],{
    cwd:fileURLToPath(repo),encoding:'utf8',timeout:4500,maxBuffer:64000,stdio:['ignore','pipe','ignore']}).trim();
   guard(/^[a-f0-9]{40}$(?![\s\S])/u.test(migrationsTree),'REHEARSAL_ARTIFACT_MISMATCH');
   const configuration={environment:cfg.environment,profile:cfg.profile,baseURL:cfg.baseURL,origin:cfg.origin,transport:'IPV4_LOOPBACK_TCP',
    modelPolicy:'disabled',candidatePolicy:'synthetic_approved_s_c_credit_only',providersConfigured:false,paymentsConfigured:false};
   rehearsal={version:'cashneuro-recognition-isolated-trial/1',status:'LOCAL_BOUNDARY_REHEARSED',preflight,
    build:{node:process.version,lockfileSha256:await sha256('pnpm-lock.yaml'),migrationFixtureSha256:await sha256('apps/api/test/postgres.ts'),migrationsTree},
    configuration,configurationSha256:recognitionDigest(configuration),database:{serverVersionNum:database.version,port:database.port,
     encoding:database.encoding,role:database.role,auth:'SCRAM',scope:'FRESH_DISPOSABLE'},
    owner:{verifiedSyntheticCohort:true,authorizedCount:1,scopeDigest:recognitionDigest({owner:home.owner,database:home.database,dataset:home.dataset}),
     otherAuthenticatedSyntheticOwnerDenied:true},operationalWitness:{signedResult:true,activeReplay:true,noUnprovedAmount:true,
     retiredTaskAndTranscriptDenied:true,ordinaryRestartTaskDenied:true,ordinaryRestartValueRedacted:true,refusalsPreservedJournal:true},
    restoreFromBackup:'NOT_RUN',timeweb:'NOT_AUTHORIZED_NOT_RUN',independent10B:'NOT_ACCESSED',deploymentAuthorized:false} as const;
  }
  await sameEffects();await noCharge();
  guard(await inspectSyntheticCreditDatasetInFixture(pg,home)&&await inspectSyntheticCreditDatasetInFixture(pg,foreign),'SEED_CHANGED');
  guard(same(await inspectSyntheticCandidateArtifact(),artifact),'TARGET_CHANGED');
  const tally=assertedRows.reduce((a,t)=>({original:a.original+t.checks.original,evaluated:a.evaluated+t.checks.evaluated,met:a.met+t.checks.met,
   failed:a.failed+t.checks.failed,notEvaluated:a.notEvaluated+t.checks.notEvaluated}),{original:0,evaluated:0,met:0,failed:0,notEvaluated:0});
  return {...metadata,target:artifact,fixtures:fixtures.map(f=>({id:f.id,sha256:f.sha256,scenarios:f.scenarios.length,turns:f.scenarios.reduce((n,s)=>n+s.turns.length,0)})),
   counts:{authored:assertedRows.length,httpResponses:assertedRows.filter(t=>t.httpStatus!==null).length,
    signedLocalResults:assertedRows.filter(t=>t.route==='SIGNED_LOCAL_RESULT').length,
    signedUnavailable:assertedRows.filter(t=>t.route==='SIGNED_LOCAL_UNAVAILABLE').length,
    held:assertedRows.filter(t=>t.route==='NOT_RUN_PREDECESSOR').length,foreignDenied,originalAssertions:tally,
    originalSelections:{matched:assertedRows.filter(t=>t.originalSelection==='MATCH').length,
     mismatched:assertedRows.filter(t=>t.originalSelection==='MISMATCH').length,
     notEvaluated:assertedRows.filter(t=>t.originalSelection==='NOT_EVALUATED').length}},
   protectedCommittedStateUnchanged:true,fixtureSourcePolicy:'APPROVED_S_C_OBSERVED_ROWS_NOT_STATEMENT_COVERAGE',turns:assertedRows,
   ...(rehearsal?{rehearsal}:{})};
 }finally{if(runtime)retireRecognitionDeterministicRuntime(runtime);try{await server?.close();}finally{await pg.close();}}
}
const inspectSyntheticCreditDatasetInFixture=async(pg:Disposable,a:Awaited<ReturnType<typeof seedSyntheticCreditActor>>)=>
 withinSyntheticCreditActor(pg,a.id,async db=>await inspectSyntheticCreditDataset(db,a.id,a.dataset.identities)===a.dataset.snapshotSha256);
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)try{
 const report=await main(process.argv.slice(2));console.log(JSON.stringify(report,null,2));
 process.exitCode=2; // The public-dev diagnostic is never acceptance authorization.
}catch(e){
 const code=e instanceof Error?e.message:'';
 console.error(JSON.stringify({...metadata,paidCalls:null,providerCalls:null,status:'DIAGNOSTIC_UNAVAILABLE',reason:/^SYNTHETIC_CREDIT_(?:COHORT|PUBLIC_COHORT)_[A-Z_]{1,48}$/u.test(code)?code:'SYNTHETIC_CREDIT_COHORT_HARNESS_FAILED'}));
 process.exitCode=1;
}
