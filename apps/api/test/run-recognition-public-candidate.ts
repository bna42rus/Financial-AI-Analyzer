/** Authenticated public-candidate diagnostics. The frozen grader and
 * 10B artifacts are not read here; runtime observation is never PASS. */
import {randomBytes,randomUUID} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {lstatSync,realpathSync} from 'node:fs';
import {request as httpRequest} from 'node:http';
import {Pool} from 'pg';
import type {PoolClient} from 'pg';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {recognitionWire,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {prepareFinance} from '../src/finance.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {gradePublic10aReadEffects,installPublic10aReadEffectsObserver} from './recognition-public-10a-effects.ts';
import {readPublicCandidateInputs,selectedPublicCandidates,selectedPublicReadDialogues,candidateDataset,candidateArchiveCalendarSupported,originalArchiveCalendarCase,publicCandidateClosedExpenseIds,selectedPublicClosedExpenseOpenings,publicCandidatesDatasetPin,publicCandidatesFactsPin} from './recognition-public-10a-candidate-input.ts';
import {public10aCandidates,public10aCaseAddress,public10aSignInAddress} from './recognition-public-10a-selection.ts';
import {inspectArchiveCalendar} from './recognition-public-10a-archive-calendar.ts';
import {provisionPublicCandidate} from './recognition-public-10a-candidate-seed.ts';
import {observePublicCandidateDialogue} from './recognition-public-10a-candidate-dialogue.ts';
import {deterministicRecognitionOperations} from '../src/analyzer-next-store.ts';
import {inspectPublicCandidateLiteralZeroBase,literalZeroBaseDiagnosticLane} from './recognition-public-10a-candidate-zero-base.ts';
import {guardPublicCandidateSignedHead,readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import {inspectPublicCandidateLiteralPercent,literalPercentDiagnosticLane,inspectPublicCandidateFreshTopicPercent,freshTopicPercentDiagnosticLane} from './recognition-public-10a-candidate-percent.ts';
import {inspectPublicCandidateClosedExpense} from './recognition-public-10a-closed-window.ts';
const fail=(reason:string):never=>{throw Error(reason);};
const metadata={version:'cashneuro-public-candidate-local/1',admission:'BLOCKED',paidCalls:0,grader:'NOT_RUN',
 closed10B:'NOT_ACCESSED_SEPARATE_OPERATOR_ONLY',pins:{candidates:public10aCandidates,datasets:publicCandidatesDatasetPin,factMap:publicCandidatesFactsPin}};
async function isolated(){
 const url=process.env.SECURITY_TEST_DATABASE_URL??'';
 if(!/^postgresql:\/\/postgres@127\.0\.0\.1:56[0-9]{3}\/postgres$/u.test(url))return fail('ISOLATED_PG_REQUIRED');
 const pool=new Pool({connectionString:url,max:1,connectionTimeoutMillis:3000});
 try{
  const {rows:[r]}=await pool.query(`SELECT current_setting('data_directory') AS data,current_setting('listen_addresses') AS listen,
   current_setting('unix_socket_directories') AS sockets,current_setting('server_version_num') AS version,
   (SELECT count(*)::int FROM pg_database WHERE datname NOT IN ('template0','template1','postgres')) AS extras,
   (SELECT count(*)::int FROM pg_roles WHERE rolname IN ('finance_api','control_api')) AS existing`);
  if(!r||!/^\/tmp\/cn-pg\.[A-Za-z0-9]{8}\/data$/u.test(r.data)||realpathSync(r.data)!==r.data||
     lstatSync(r.data).uid!==process.getuid?.()||lstatSync(r.data).mode&0o077||
     r.listen!=='127.0.0.1'||r.sockets!==''||!/^18[0-9]{4}$/u.test(r.version)||r.extras!==0||r.existing!==0)
    return fail('ISOLATED_PG_REQUIRED');
 }catch{return fail('ISOLATED_PG_REQUIRED');}
 finally{await pool.end();}
}
type CandidateResponse=Readonly<{statusCode:number;json():unknown;cookies:readonly string[]}>;
type CandidatePath='/auth/sign-in/email'|'/finance/analyzer-context'|'/finance/analyzer-chat'|'/finance/analyzer-task';
const loopback='127.0.0.1';
function loopbackCandidatePost(port:number,path:CandidatePath,payload:Record<string,unknown>,origin:string,cookie?:string){
 return new Promise<CandidateResponse>((resolve,reject)=>{
  const raw=JSON.stringify(payload);
  const localFailure=()=>Error('LOOPBACK_HTTP_REQUIRED');
  // node:http with a fixed numeric host and no proxy, redirects, or reused agent.
  const call=httpRequest({hostname:loopback,port,path,method:'POST',agent:false,timeout:30_000,
   headers:{origin,'content-type':'application/json','content-length':Buffer.byteLength(raw),...(cookie?{cookie}:{})}},response=>{
   if(response.socket.remoteAddress!==loopback||response.socket.remotePort!==port)return call.destroy(localFailure());
   const chunks:Buffer[]=[];let size=0;
   response.on('data',(chunk:Buffer)=>{
    size+=chunk.length;
    if(size>1_048_576)call.destroy(localFailure());else chunks.push(chunk);
   });
   response.once('error',()=>reject(localFailure()));
   response.once('end',()=>resolve({statusCode:response.statusCode??0,json:()=>JSON.parse(Buffer.concat(chunks).toString('utf8')),
    cookies:(response.headers['set-cookie']??[]).map(c=>c.split(';',1)[0]!)}));
  });
  call.once('timeout',()=>call.destroy(localFailure()));
  call.once('error',()=>reject(localFailure()));
  call.end(raw);
 });
}
async function run([inputDir, mode,_sha,datasetFlag,...ids]:string[]){
 if(!inputDir)return fail('PUBLIC_10A_CANDIDATE_INPUT_CHANGED');
 const source=readPublicCandidateInputs(inputDir);
 if(mode==='--inventory'){
  const lanes:Record<string,{cases:number;turns:number}>={};
  for(const c of source.cases){const count=lanes[c.lane]??={cases:0,turns:0};count.cases++;count.turns+=c.turns.length;}
  return {...metadata,status:'INVENTORY_ONLY',lanes,factSources:source.factSources,
   separateClosedExpenseOpeningDiagnostics:publicCandidateClosedExpenseIds(source),
   rows:source.cases.map(({id,dataset,family,turns,lane})=>({id,dataset,family,turns:turns.length,lane,status:'NOT_RUN'}))};
 }
 const dataset=datasetFlag?.slice(10);
 if((mode!=='--observe'&&mode!=='--archived-calendar'&&mode!=='--observe-dialogue'&&mode!=='--observe-closed-window')||!candidateDataset(dataset))return fail('PUBLIC_10A_CANDIDATE_INPUT_CHANGED');
 const archived=mode==='--archived-calendar',dialogue=mode==='--observe-dialogue',closedWindow=mode==='--observe-closed-window';
 if(archived&&(ids.length<1||ids.length>6||new Set(ids).size!==ids.length||
    ids.some(id=>!candidateArchiveCalendarSupported(id)||!originalArchiveCalendarCase(source,dataset,id))))
    return fail('ARCHIVE_SCOPE_DENIED');
 const selected=archived?[]:dialogue?selectedPublicReadDialogues(source,dataset,ids):
  closedWindow?selectedPublicClosedExpenseOpenings(source,dataset,ids):selectedPublicCandidates(source,dataset,ids);
 await isolated();
 const pg=await postgresFixture(),actor='public-10a-'+randomUUID(),foreign='public-candidate-foreign-'+randomUUID(),password=token()+'!Aa';
 const email=actor+'@example.test',fixture=source.datasets[dataset];
 let server:Awaited<ReturnType<typeof createServer>>|undefined,attempts=0;
 const within=async<T>(owner:string,fn:(db:PoolClient)=>Promise<T>)=>{
  const db=await pg.finance.connect();
  try{await db.query('BEGIN');await prepareFinance(db,owner);const value=await fn(db);await db.query('COMMIT');return value;}
  catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 };
 try{
  for(const [a,mail] of [[actor,email],[foreign,foreign+'@example.test']]){
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Public candidate test',$2,true,now(),now())",[a,mail]);
   await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a]);
  }
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[actor+'-account',actor,await hashPassword(password)]);
  await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day',$2,0,0,true,'{\"source\":\"override\",\"limit\":10000}')",[actor,fixture.timezone]);
  await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[actor]);
  const home=await within(actor,db=>provisionPublicCandidate(db,actor,dataset,fixture,false));
  const away=await within(foreign,db=>provisionPublicCandidate(db,foreign,dataset,fixture,true));
  const seal=await within(actor,home.inspect),otherSeal=await within(foreign,away.inspect);
  const scope=async()=>{if((await within(actor,home.inspect)).seal!==seal.seal||(await within(foreign,away.inspect)).seal!==otherSeal.seal)fail('DATASET_CHANGED');};
  const config:Config={profile:'finance',pool:pg.finance,baseURL:'https://public-candidate-api.example.test',
   origin:'https://public-candidate-app.example.test',authSecret:token(),wrappingKey:randomBytes(32),environment:'test',
   analyzerNextEmails:[email],assistantProvider:createTestAssistantProvider(pg.finance,async()=>{
    attempts++;return fail('PROVIDER_FORBIDDEN');},{projectId:'test/public-candidate',projectPeriodStart:'2020-01-01T00:00:00Z',
     projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'})};
  const stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
  const freshTopic=selected[0]?.lane===freshTopicPercentDiagnosticLane;
  server=await createServer(config,createRecognitionHttpTestRuntime(undefined,undefined,rows=>{
   const id=rows[0]?.requestId;if(id)stages.set(id,rows);
  },dialogue?deterministicRecognitionOperations:freshTopic?{allowFreshCalculatorTopic:true}:undefined));
  const app=server;
  const signedOpening=freshTopic||closedWindow;
  const literalTcp=dialogue||signedOpening||selected[0]?.lane===literalPercentDiagnosticLane||selected[0]?.lane===literalZeroBaseDiagnosticLane;
  if(literalTcp)await app.fastify.listen({host:loopback,port:0});
  const address=literalTcp?app.fastify.server.address():null;
  if(literalTcp&&(!address||typeof address==='string'||address.address!==loopback||address.family!=='IPv4'||address.port<1))
   return fail('LOOPBACK_HTTP_REQUIRED');
  const tcpPort=typeof address==='object'?address?.port:undefined;
  const call=async(url:CandidatePath,payload:Record<string,unknown>,address:string,cookie?:string)=>{
   if(tcpPort)return loopbackCandidatePost(tcpPort,url,payload,config.origin,cookie);
   const injected=await app.fastify.inject({method:'POST',url,payload,remoteAddress:address,
    headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{})}});
   return {statusCode:injected.statusCode,json:()=>injected.json(),cookies:injected.cookies.map(c=>c.name+'='+c.value)};
  };
  const signedIn=await call('/auth/sign-in/email',{email,password},public10aSignInAddress);
  if(signedIn.statusCode!==200||!signedIn.cookies.length)return fail('AUTH_FAILED');
  const cookie=signedIn.cookies.join('; ');
  const load=await call('/finance/analyzer-context',{generation:seal.generation},public10aSignInAddress,cookie);
  const isNeutral=(r:Awaited<ReturnType<typeof call>>)=>{if(r.statusCode!==200)return false;
   const body=r.json();return body.revision===0&&body.filter&&Object.keys(body.filter).length===0&&body.touched&&Object.keys(body.touched).length===0;};
  if(!isNeutral(load)||!isNeutral(await call('/finance/analyzer-context',{generation:seal.generation,
   change:{id:randomUUID(),revision:0,filter:{},touched:[]}},public10aSignInAddress,cookie)))return fail('AUTH_FAILED');
  await scope();
  if(archived){
   const outcomes=ids.map(id=>{
    const row=originalArchiveCalendarCase(source,dataset,id);
    if(!row)return fail('ARCHIVE_SCOPE_DENIED');
    return inspectArchiveCalendar({source,selectedScope:seal,request:{id:randomUUID(),actor,generation:seal.generation,caseId:id,
     dataset,sourceDigest:recognitionDigest(row.text)}});
   });
   await scope();
   return {...metadata,status:'CALENDAR_COMPONENT_ONLY',dataset,rows:{actor:seal.rows,foreign:otherSeal.rows},
    authenticatedWorkspace:true,foreignRowsExcludedByRls:true,analyzerRequests:0,model:'NOT_RUN',outcomes};
  }
  const readEffects=await installPublic10aReadEffectsObserver(pg.owner);
  if(dialogue){
   const observed=[];
   for(const [ordinal,row] of selected.entries()){
    const addr=public10aCaseAddress(ordinal),chat=await call('/finance/analyzer-chat',{id:randomUUID(),create:true},addr,cookie);
    if(chat.statusCode!==200)return fail('HTTP_UNAVAILABLE');
    const {id:chatId,chatEpoch}=chat.json();
    observed.push(...await observePublicCandidateDialogue({caseId:row.id,turns:row.turns,actor,key:config.wrappingKey,clock:fixture.clock,
     timezone:fixture.timezone,readEffects,begin:p=>beginLocalRecognitionHttpObservation(pg.owner,actor,p),
     request:text=>({id:randomUUID(),chatId,chatEpoch,generation:seal.generation,globalRevision:0,text}),
     send:p=>call('/finance/analyzer-task',p,addr,cookie),stages:id=>{const out=stages.get(id);stages.delete(id);return out;},
     within:fn=>within(actor,fn),scope,checkProvider:()=>{if(attempts)fail('PROVIDER_FORBIDDEN');},
     inHome:id=>home.labelsByOperation.has(id),inOther:id=>away.labelsByOperation.has(id)}));
   }
   await scope();
   return {...metadata,status:'DIALOGUE_DIAGNOSTIC_NOT_ACCEPTED',dataset,transport:'LOOPBACK_HTTP_TCP',
    workspaceRowsBound:true,foreignRowsExcludedByRls:true,coverage:'ARCHIVED_INTERVAL_NOT_ATTESTED',exactClock:'NOT_ATTESTED',
    authoredTurns:selected.length*4,submittedTurns:observed.filter(r=>r.status!=='PREDECESSOR_NOT_VERIFIED').length,
    observedTurns:observed.filter(r=>r.status==='SIGNED_LOCAL_ROUTE_NOT_GRADED').length,model:'NOT_RUN',
    runtimePins:{registry:recognitionWire.registryHash,plan:recognitionWire.planHash,semantic:recognitionWire.semanticHash,prompt:recognitionWire.promptHash},
    outcomes:observed};
  }
  const outcomes=[];
  for(const [ordinal,row] of selected.entries()){
   const address=public10aCaseAddress(ordinal),result=await call('/finance/analyzer-chat',{id:randomUUID(),create:true},address,cookie);
   if(result.statusCode!==200)return fail('HTTP_UNAVAILABLE');
   const {id:chatId,chatEpoch}=result.json(),text=row.turns[0]!;
   const payload={id:randomUUID(),chatId,chatEpoch,generation:seal.generation,globalRevision:0,text};
   const topicScope={ownerId:actor,chatId,chatEpoch,generation:seal.generation};
   if(signedOpening&&await within(actor,db=>readCandidateDialogueHead(db,topicScope))!==null)return fail('DIALOGUE_HEAD_UNVERIFIED');
   const finishEffects=await readEffects.begin(actor,payload),finish=await beginLocalRecognitionHttpObservation(pg.owner,actor,payload);
   const response=await call('/finance/analyzer-task',payload,address,cookie);
   if(attempts!==0)return fail('PROVIDER_FORBIDDEN');
   await scope();
   const literal=row.lane===literalPercentDiagnosticLane,zeroBase=row.lane===literalZeroBaseDiagnosticLane;
   if(response.statusCode!==200){
    if(signedOpening&&!await finishEffects.refusalLeftProtectedStateUnchanged())return fail('UNEXPECTED_EFFECT');
    outcomes.push({caseId:row.id,status:'HTTP_NOT_CAPTURED',httpStatus:response.statusCode,
     ...(literal?{literalEvidence:'TYPED_LITERAL_EVIDENCE_NOT_CAPTURED'}:{}),
     ...(zeroBase?{zeroBaseEvidence:'TYPED_ZERO_BASE_EVIDENCE_NOT_CAPTURED'}:{}),
     ...(freshTopic?{freshTopicEvidence:'TYPED_LITERAL_EVIDENCE_NOT_CAPTURED',usesArchivedClock:false}:{}),
     ...(closedWindow?{turn:1,heldFollowUpTurns:row.turns.length-1,closedExpenseEvidence:'SIGNED_OBSERVED_WINDOW_NOT_CAPTURED',
      usesArchivedClock:false}:{})});continue;
   }
   const observed=await finish(response,stages.get(payload.id));stages.delete(payload.id);
   const {request,stageJournal,selectionCoverage,execution}=observed.evidence;
   const provedLocal=!!(stageJournal.localRouteTrace&&observed.evidence.semantic&&observed.evidence.plan&&execution);
   let effects;
   if(signedOpening&&!provedLocal){
    if(!await finishEffects.refusalLeftProtectedStateUnchanged())return fail('UNEXPECTED_EFFECT');
   }else effects=await finishEffects(observed.evidence);
   if(observed.financialAfterHash!==observed.financialBeforeHash)return fail('UNEXPECTED_EFFECT');
   const grade=(zeroBase||signedOpening&&provedLocal)?gradePublic10aReadEffects({...observed.evidence.effects,readOnlyAttestation:effects},
    {...observed.evidence,financialBeforeHash:observed.financialBeforeHash,financialAfterHash:observed.financialAfterHash}):null;
   if(signedOpening&&(grade==='FAIL'||grade==='NOT_RUN'))return fail(grade==='FAIL'?'UNEXPECTED_EFFECT':'PUBLIC_10A_EFFECTS_OBSERVER_UNAVAILABLE');
   const verifiedReadEffects=grade==='PASS';
   let freshTopicEvidence:ReturnType<typeof inspectPublicCandidateFreshTopicPercent>|undefined;
   let closedExpenseEvidence:ReturnType<typeof inspectPublicCandidateClosedExpense>|undefined;
   let authenticatedReplay=false,unauthenticatedReplayDenied=false;
   if(signedOpening){
    const firstHead=provedLocal?
     await within(actor,db=>guardPublicCandidateSignedHead(db,topicScope,config.wrappingKey,observed,null)):null;
    if(freshTopic)freshTopicEvidence=inspectPublicCandidateFreshTopicPercent(text,observed.evidence,verifiedReadEffects,firstHead?.prior==='FIRST_TURN');
    if(closedWindow)closedExpenseEvidence=inspectPublicCandidateClosedExpense(text,fixture,observed.evidence,
      verifiedReadEffects,firstHead?.prior==='FIRST_TURN',id=>home.labelsByOperation.get(id),id=>away.labelsByOperation.has(id));
    if(freshTopicEvidence==='FIRST_SIGNED_TOPIC_LITERAL_NOT_GRADED'||closedExpenseEvidence==='SIGNED_OBSERVED_EXPENSES_NOT_GRADED'){
     const beforeReplay=await readEffects.begin(actor,payload),replay=await call('/finance/analyzer-task',payload,address,cookie),reopened=replay.json();
     const first=observed.evidence.visibleResponse.body;
     if(attempts||!await beforeReplay.refusalLeftProtectedStateUnchanged())return fail('UNEXPECTED_EFFECT');
     if(replay.statusCode!==200||stages.has(payload.id)||reopened.id!==payload.id||reopened.result?.replayed!==true||
        reopened.result.understandingCalls!==0||reopened.result.planDigest!==first.result.planDigest||!same(reopened.answer,first.answer)||
        !same(await within(actor,db=>readCandidateDialogueHead(db,topicScope)),firstHead?.head))
       return fail('DIALOGUE_HEAD_UNVERIFIED');
     authenticatedReplay=true;
     if(closedWindow){
      const beforeDenied=await readEffects.begin(actor,payload),denied=await call('/finance/analyzer-task',payload,address);
      if(denied.statusCode!==401||!same(denied.json(),{code:'AUTH_REQUIRED'})||stages.has(payload.id)||
         !await beforeDenied.refusalLeftProtectedStateUnchanged()||!same(await within(actor,db=>readCandidateDialogueHead(db,topicScope)),firstHead?.head))
       return fail('DIALOGUE_HEAD_UNVERIFIED');
      unauthenticatedReplayDenied=true;
     }
    }
   }
   const frozenClockMatches=Date.parse(request.clock)===Date.parse(fixture.clock)&&request.timezone===fixture.timezone;
   const contributorIds=selectionCoverage?.operationIds;
   if(contributorIds?.some(id=>!home.labelsByOperation.has(id)||away.labelsByOperation.has(id)))return fail('DATASET_CHANGED');
   outcomes.push({caseId:row.id,status:stageJournal.localRouteTrace?'LOCAL_ROUTE_CAPTURED_NOT_GRADED':'HTTP_CAPTURED_NO_LOCAL_ROUTE',
    httpStatus:response.statusCode,publicationBound:true,sourceClockMatched:frozenClockMatches,
    structuralEvidenceCaptured:!!observed.evidence.semantic&&!!observed.evidence.plan,executionCaptured:execution!==undefined,
    contributorEvidence:contributorIds?'ACTUAL_AUTHORIZED_ROWS_ONLY':'NOT_CAPTURED',
    contributorCount:contributorIds?.length??null,financialTablesUnchanged:true,readEffectsCaptured:!!effects,
    ...(literal?{literalEvidence:inspectPublicCandidateLiteralPercent(text,observed.evidence,!!effects),usesArchivedClock:false}:{}),
    ...(zeroBase?{zeroBaseEvidence:inspectPublicCandidateLiteralZeroBase(text,observed.evidence,verifiedReadEffects),usesArchivedClock:false}:{}),
    ...(freshTopic?{freshTopicEvidence,authenticatedReplay,usesArchivedClock:false}:{}),
    ...(closedWindow?{turn:1,heldFollowUpTurns:row.turns.length-1,closedExpenseEvidence,authenticatedReplay,unauthenticatedReplayDenied,usesArchivedClock:false}:{})});
  }
  return {...metadata,status:closedWindow?'CLOSED_EXPENSE_OPENING_DIAGNOSTIC_NOT_ACCEPTED':'DIAGNOSTIC_NOT_ACCEPTED',dataset,rows:{actor:seal.rows,foreign:otherSeal.rows},
   coverage:'ARCHIVED_INTERVAL_NOT_ATTESTED',exactClock:'NOT_ATTESTED',workspaceRowsBound:true,foreignRowsExcludedByRls:true,
   transport:tcpPort?'LOOPBACK_HTTP_TCP':'FASTIFY_IN_PROCESS',admittedCases:selected.length,observedTurns:outcomes.filter(o=>'publicationBound' in o&&o.publicationBound).length,model:'NOT_RUN',
   ...(closedWindow?{scope:'FIRST_TURN_ONLY',verifiedObservedClosedExpenseTurns:outcomes.filter(o=>
     o.closedExpenseEvidence==='SIGNED_OBSERVED_EXPENSES_NOT_GRADED'&&'authenticatedReplay' in o&&o.authenticatedReplay&&o.unauthenticatedReplayDenied===true).length,
     heldFollowUpTurns:selected.reduce((n,r)=>n+r.turns.length-1,0),formalUse:'NONE'}:{}),
   ...(freshTopic?{verifiedFreshTopicTurns:outcomes.filter(o=>o.freshTopicEvidence==='FIRST_SIGNED_TOPIC_LITERAL_NOT_GRADED'&&'authenticatedReplay' in o&&o.authenticatedReplay).length}:{}),
   runtimePins:{registry:recognitionWire.registryHash,plan:recognitionWire.planHash,semantic:recognitionWire.semanticHash,prompt:recognitionWire.promptHash},outcomes};
 }finally{try{await server?.close();}finally{await pg.close();}}
}
try{console.log(JSON.stringify(await run(process.argv.slice(2)),null,2));}
catch(e){
 const message=e instanceof Error?e.message:'';

 console.error(JSON.stringify({reason:message==='PUBLIC_10A_CANDIDATE_INPUT_CHANGED'?'INPUT_CHANGED':
  /^[A-Z_]{1,41}$/u.test(message)?message:'HARNESS_FAILED'}));process.exitCode=1;
}
