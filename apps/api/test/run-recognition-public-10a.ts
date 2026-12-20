/** Public 10A offline only. Gate input before touching the disposable
 * database. Never send expectations or IDs to the application as prompts. */
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PoolClient } from 'pg';
import { recognitionLegacyAssertions } from '../../../scripts/analyzer-recognition-regression.ts';
import { createIndependentObservationCapture } from '../../../scripts/analyzer-independent-observation.mjs';
import { createTestAssistantProvider } from '../src/analyzer-assistant-provider.ts';
import { assistantRuntimeManifest } from '../src/analyzer-assistant-manifest.ts';
import { prepareStandardAcceptance } from '../src/analyzer-acceptance-provision.ts';
import { inspectAcceptanceSeal } from '../src/analyzer-acceptance-seal.ts';
import { createRecognitionHttpTestRuntime } from '../src/analyzer-recognition-engine.ts';
import type { RecognitionHttpStageObservation } from '../src/analyzer-recognition-engine.ts';
import { deterministicRecognitionOperations } from '../src/analyzer-next-store.ts';
import { recognitionWire } from '../src/analyzer-recognition-wire.ts';
import { inspectRecognitionSavedViewStaging } from '../src/analyzer-recognition-saved-view-receipt.ts';
import type { NextRecognitionPublicationReply } from '../src/analyzer-next-store.ts';
import { hashPassword, token } from '../src/crypto.ts';
import { financeProfile } from '../src/finance-profile.ts';
import { inspectPublic10aEmpty } from './recognition-public-10a-empty.ts';
import { installPublic10aReadEffectsObserver } from './recognition-public-10a-effects.ts';
import { prepareFinance } from '../src/finance.ts';
import { createServer } from '../src/server.ts';
import type { Config } from '../src/types.ts';
import { postgresFixture } from './postgres.ts';
import {inspectPublic10aClarification,possiblePublic10aClarification,type ObservedQuestion} from './recognition-public-10a-clarification.ts';
import { beginLocalRecognitionHttpObservation } from './recognition-independent-http-evidence.ts';
import { inspectAuthenticSavedView } from './recognition-saved-view-diagnostic.ts';
import {public10aCapturedBlocker,public10aHttpBlocker,public10aOfflineHold} from './recognition-public-10a-blockers.ts';
import {admitPublic10aIsolatedRefresh,observePublic10aIsolatedRefresh} from './recognition-public-10a-isolated-refresh.ts';
import {observePublic10aGapResults} from './recognition-public-10a-gap-result.ts';
import {observePublicOwnedOutputChoices} from './recognition-public-10a-owned-output.ts';
import {isPublicDiagnosticHttpPath,publicDiagnosticLoopback,publicDiagnosticPost,type PublicDiagnosticHttpPath} from './recognition-public-10a-loopback.ts';
import {isolatedSyntheticCreditPostgres} from './run-recognition-synthetic-credit-cohort.ts';
import { loadPublic10ALedgerCases, public10aMigration, public10aCandidates, public10aCaseAddress, public10aSealedDataset, public10aSignInAddress } from './recognition-public-10a-selection.ts';

const repo=realpathSync(fileURLToPath(new URL('../../../',import.meta.url)));
const git=(...args:string[])=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const sha=(text:string)=>createHash('sha256').update(text).digest('hex');
function target(){
  if(git('status','--porcelain','--untracked-files=normal'))throw Error('PUBLIC_10A_CLEAN_CHECKOUT_REQUIRED');
  return {sha:git('rev-parse','--verify','HEAD^{commit}'),tree:git('rev-parse','--verify','HEAD^{tree}'),
    registryHash:recognitionWire.registryHash,semanticHash:recognitionWire.semanticHash,
    planHash:recognitionWire.planHash,promptHash:recognitionWire.promptHash};
}
function output(path:string){
  if(!isAbsolute(path)||resolve(path)!==path||realpathSync(path)!==path||!relative(repo,path).startsWith('..'+sep))
    throw Error('PUBLIC_10A_PRIVATE_OUTPUT_REQUIRED');
  const st=lstatSync(path);
  if(!st.isDirectory()||st.uid!==process.getuid?.()||(st.mode&0o077)!==0||readdirSync(path).length)
    throw Error('PUBLIC_10A_PRIVATE_OUTPUT_REQUIRED');
  return path;
}
async function run(args:string[]){
  if(args.length<3||!isAbsolute(args[0]!))throw Error('PUBLIC_10A_USAGE');
  const [publicDir,outputDir,...rest]=args,identity=target(),directory=output(outputDir!);
  const datasetOption=rest[0]?.startsWith('--dataset=')?rest.shift()?.slice('--dataset='.length):undefined;
  const dataSet=datasetOption??'standard_ledger';
  if(!public10aSealedDataset(dataSet))throw Error('PUBLIC_10A_DATASET_INVALID');
  const selectedSpecial=rest[0]==='--isolated-bank-refresh';if(selectedSpecial)rest.shift();
  const ownedOutputDiagnostic=!selectedSpecial&&rest[0]==='--observe-owned-output-choice';if(ownedOutputDiagnostic)rest.shift();
  const gapDiagnostic=!selectedSpecial&&!ownedOutputDiagnostic&&rest[0]==='--observe-gap-results';if(gapDiagnostic)rest.shift();
  const firstTurnDiagnostic=ownedOutputDiagnostic||gapDiagnostic;
  if(firstTurnDiagnostic&&(dataSet!=='standard_ledger'||rest.length>16))throw Error('PUBLIC_10A_OWNED_OUTPUT_SCOPE_DENIED');
  const {cases,standardInventory,selectedDatasetInventory}=loadPublic10ALedgerCases(publicDir!,rest,dataSet),notes:unknown[]=[];
  const admitted=selectedSpecial?admitPublic10aIsolatedRefresh(cases.length===1?cases[0]!.turns:[],cases[0]?.blocked??null,dataSet):null;
  if(!admitted&&!firstTurnDiagnostic&&cases.every(c=>c.blocked))return {version:'cashneuro-public-10a-runtime/1',target:identity,paidCalls:0,observedTurns:0,
    admission:'BLOCKED',standardInventory,selectedDatasetInventory,outcomes:cases.map(c=>({caseId:c.caseId,outcome:'BLOCKED',reason:c.blocked,diagnostic:public10aOfflineHold(c.blocked??'')}))};
  if(admitted||firstTurnDiagnostic)await isolatedSyntheticCreditPostgres();
  const source=(await assistantRuntimeManifest()).sourceSha256;
  const pg=await postgresFixture(),actor='public-10a-'+randomUUID(),email=actor+'@example.test',password=token()+'!Aa';
  let attempts=0,app:Awaited<ReturnType<typeof createServer>>|undefined;
  const within=async<T>(fn:(db:PoolClient)=>Promise<T>,discard=false)=>{
    const db=await pg.finance.connect();
    try{
      await db.query('BEGIN');await prepareFinance(db,actor);
      const value=await fn(db);await db.query(discard?'ROLLBACK':'COMMIT');return value;
    }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
  };
  try{
    await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Public 10A test',$2,true,now(),now())",[actor,email]);
    await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[actor]);
    await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[actor+'-account',actor,await hashPassword(password)]);
    await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')",[actor]);
    await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[actor]);
    const seal=await within(async db=>{
      if(dataSet!=='empty_workspace')return prepareStandardAcceptance(db,actor,source,dataSet);
      await financeProfile(db,actor,{timezone:'Europe/Moscow',followsDevice:false});
      return null;
    });
    const inspect=()=>within(async db=>seal?await inspectAcceptanceSeal(db,actor,source,seal):await inspectPublic10aEmpty(db,actor,source));
    const workspace=await inspect();if(workspace?.dataSet!==dataSet)throw Error('PUBLIC_10A_DATASET_SEAL_INVALID');
    const config:Config={profile:'finance',pool:pg.finance,baseURL:'https://public-10a-api.example.test',
      origin:'https://public-10a-app.example.test',authSecret:token(),wrappingKey:randomBytes(32),environment:'test',
      analyzerNextEmails:[email],assistantProvider:createTestAssistantProvider(pg.finance,async()=>{
        attempts++;throw Error('PUBLIC_10A_PROVIDER_DISALLOWED');
      },{projectId:'test/public-10a',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'})};
    const stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
    app=await createServer(config,createRecognitionHttpTestRuntime(undefined,undefined,rows=>{
      const id=rows[0]?.requestId;if(id)stages.set(id,rows);
    // These local-only capabilities are uniform for every eligible case.
    // The test operator never passes fixture names, answers, or expected
    // values to the app, and production bootstrap is not affected.
    },ownedOutputDiagnostic?{writeOwnedChoiceClarification:true}:deterministicRecognitionOperations));
    const server=app;
    let post:((url:PublicDiagnosticHttpPath,payload:Record<string,unknown>,cookie?:string)=>ReturnType<typeof publicDiagnosticPost>)|undefined;
    if(firstTurnDiagnostic){
      await server.fastify.listen({host:publicDiagnosticLoopback,port:0});
      const a=server.fastify.server.address();
      if(!a||typeof a==='string'||a.address!==publicDiagnosticLoopback||a.family!=='IPv4'||a.port<1)
        throw Error('PUBLIC_10A_OWNED_OUTPUT_TCP_REQUIRED');
      post=(path,payload,cookie)=>publicDiagnosticPost(a.port,path,payload,config.origin,cookie);
    }
    const call=async(url:string,payload:Record<string,unknown>,remoteAddress:string,cookie?:string)=>{
      if(post){
        if(!isPublicDiagnosticHttpPath(url))throw Error('PUBLIC_10A_OWNED_OUTPUT_SCOPE_DENIED');
        const r=await post(url,payload,cookie);
        return {...r,json:()=>r.json() as ReturnType<Awaited<ReturnType<typeof server.fastify.inject>>['json']>};
      }
      const r=await server.fastify.inject({method:'POST',url,payload,remoteAddress,
        headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{})}});
      return {statusCode:r.statusCode,json:()=>r.json(),cookies:r.cookies.map(c=>c.name+'='+c.value)};
    };
    const login=await call('/auth/sign-in/email',{email,password},public10aSignInAddress);
    if(login.statusCode!==200||!login.cookies.length)throw Error('PUBLIC_10A_AUTH_FAILED');
    const cookie=login.cookies.join('; ');
    // Mirror the browser's first filterQueue.synchronize for an empty filter:
    // load the context, then CAS-acknowledge the neutral filter. A cold direct
    // task otherwise writes analyzer_globals on the first measured turn.
    // These are explicit authenticated setup calls before the DB observer;
    // analyzer_globals and analyzer_global_change remain protected per turn.
    // An untouched exact neutral acknowledgement records only the change ID.
    const emptyRecord=(value:unknown)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===0;
    const load=await call('/finance/analyzer-context',{generation:workspace.generation},public10aSignInAddress,cookie);
    const initial=load.statusCode===200?load.json():null;
    if(!initial||initial.revision!==0||!emptyRecord(initial.filter)||!emptyRecord(initial.touched))
      throw Error('PUBLIC_10A_NEUTRAL_CONTEXT_REQUIRED');
    const sync=await call('/finance/analyzer-context',{generation:workspace.generation,change:{
      id:randomUUID(),revision:initial.revision,filter:{},touched:[],
    }},public10aSignInAddress,cookie);
    const acknowledged=sync.statusCode===200?sync.json():null;
    if(!acknowledged||acknowledged.revision!==initial.revision||!emptyRecord(acknowledged.filter)||
      !emptyRecord(acknowledged.touched)||attempts!==0||(await inspect())?.sealSha256!==workspace.sealSha256)
      throw Error('PUBLIC_10A_NEUTRAL_CONTEXT_REQUIRED');
    const globalRevision:number=acknowledged.revision;
    const readEffects=await installPublic10aReadEffectsObserver(pg.owner);
    if(gapDiagnostic){
      if(!post||workspace.dataSet!=='standard_ledger')throw Error('PUBLIC_10A_GAP_RESULT_UNATTESTED');
      const report=await observePublic10aGapResults({entries:cases,pg,actor,generation:workspace.generation,globalRevision,
        key:config.wrappingKey,post,cookie,within,stages,readEffects,attempts:()=>attempts,
        sealCurrent:async()=>(await inspect())?.sealSha256===workspace.sealSha256});
      if(attempts||JSON.stringify(target())!==JSON.stringify(identity))throw Error('PUBLIC_10A_GAP_RESULT_UNATTESTED');
      return {target:identity,...report};
    }
    if(ownedOutputDiagnostic){
      if(!post||workspace.dataSet!=='standard_ledger')throw Error('PUBLIC_10A_OWNED_OUTPUT_SCOPE_DENIED');
      const report=await observePublicOwnedOutputChoices({entries:cases,pg,actor,generation:workspace.generation,globalRevision,
        key:config.wrappingKey,post,cookie,within,stages,readEffects,attempts:()=>attempts,
        sealCurrent:async()=>(await inspect())?.sealSha256===workspace.sealSha256});
      if(attempts||JSON.stringify(target())!==JSON.stringify(identity))throw Error('PUBLIC_10A_OWNED_OUTPUT_TARGET_CHANGED');
      return {version:'cashneuro-public-10a-owned-output-opening/1',target:identity,dataset:'standard_ledger',...report};
    }
    if(admitted){
      if(workspace.dataSet!=='standard_ledger')throw Error('PUBLIC_10A_ISOLATED_REFRESH_WRONG_DATASET');
      const report=await observePublic10aIsolatedRefresh({permit:admitted,pg,actor,workspace,globalRevision,key:config.wrappingKey,within,
        call:(url,payload)=>call(url,payload,public10aCaseAddress(0),cookie),inspectOriginal:async()=>{const v=await inspect();return v?.dataSet==='standard_ledger'?v:null;},stages,readEffects});
      if(attempts!==0||JSON.stringify(target())!==JSON.stringify(identity))throw Error('PUBLIC_10A_ISOLATED_REFRESH_TARGET_CHANGED');
      return {...report,target:identity};
    }
    const manifest={version:'cashneuro-public-10a-capture-manifest/1',target:identity,primaryModel:'',syntheticOnly:true,
      migration:public10aMigration,candidates:public10aCandidates,datasetSeals:{[dataSet]:workspace.sealSha256}};
    const manifestBytes=JSON.stringify(manifest)+'\n',manifestSha256=sha(manifestBytes);
    const manifestPath=join(directory,'manifest.json'),capturePath=join(directory,'capture');
    writeFileSync(manifestPath,manifestBytes,{flag:'wx',mode:0o600});mkdirSync(capturePath,{mode:0o700});
    const capture=createIndependentObservationCapture({outputDirectory:capturePath,targetSha:identity.sha,frozenManifestSha256:manifestSha256});
    let observedTurns=0,localRouteTurns=0;
    // Fresh chats isolate cases without editing or deleting message history.
    // Keep every captured chat until after capture.finish and final read checks;
    // postgresFixture then tears down only its disposable database.
    for(const [ordinal,entry] of cases.entries()){
      if(entry.blocked){notes.push({caseId:entry.caseId,outcome:'BLOCKED',reason:entry.blocked,diagnostic:public10aOfflineHold(entry.blocked)});continue;}
      const address=public10aCaseAddress(ordinal);
      const chat=await call('/finance/analyzer-chat',{id:randomUUID(),create:true},address,cookie);
      if(chat.statusCode!==200)throw Error('PUBLIC_10A_CHAT_UNAVAILABLE');
      const c=chat.json() as {id:string;chatEpoch:string};
      let priorBlocked=false,pendingQuestion:ObservedQuestion|null=null;
      const seen=new Map<string,{body:Parameters<typeof beginLocalRecognitionHttpObservation>[2];reply:NextRecognitionPublicationReply}>();
      let prior:Parameters<typeof beginLocalRecognitionHttpObservation>[2]|undefined;
      for(const row of entry.turns){
        if(priorBlocked){notes.push({caseId:entry.caseId,turn:row.turn,outcome:'BLOCKED',reason:'PRIOR_TURN_UNAVAILABLE',diagnostic:public10aOfflineHold('PRIOR_TURN_UNAVAILABLE')});continue;}
        // The application receives only the frozen utterance and authenticated
        // routing fields. No legacy check, oracle or expected value is sent.
        const payload={id:randomUUID(),chatId:c.id,chatEpoch:c.chatEpoch,generation:workspace.generation,globalRevision,text:row.expected.text};
        const finishEffects=await readEffects.begin(actor,payload);
        const finish=await beginLocalRecognitionHttpObservation(pg.owner,actor,payload);
        const response=await call('/finance/analyzer-task',payload,address,cookie);
        if(attempts)throw Error('PUBLIC_10A_PROVIDER_DISALLOWED');
        if(response.statusCode!==200){
          let error:unknown;try{error=response.json();}catch{}
          notes.push({caseId:entry.caseId,turn:row.turn,outcome:'BLOCKED',reason:'HTTP_UNAVAILABLE',httpStatus:response.statusCode,
            diagnostic:public10aHttpBlocker(response.statusCode,error)});priorBlocked=true;continue;
        }
        const completed=await finish(response,stages.get(payload.id),async(stored,publication,visible,stageCount)=>{
          const marked=inspectRecognitionSavedViewStaging(stored.staged,publication);
          const parent=marked.status==='marked_view'?seen.get(marked.receipt.parent.head):undefined;
          if(!prior||!parent||marked.status!=='marked_view')return false;
          const scope={ownerId:actor,chatId:c.id,chatEpoch:c.chatEpoch,generation:workspace.generation},priorBody=prior;
          try{
            await within(db=>inspectAuthenticSavedView(db,config.wrappingKey,{scope,body:payload,priorBody,
              parentBody:parent.body,visible,parentVisible:parent.reply,view:marked.receipt.view,stagesForChild:stageCount}));
          }catch(error){
            if(error instanceof Error&&error.message==='SAVED_VIEW_DIAGNOSTIC_UNVERIFIED')
              throw Error('PUBLIC_10A_SAVED_VIEW_UNVERIFIED');
            throw error;
          }
          return true;
        });stages.delete(payload.id);
        const readOnlyAttestation=await finishEffects(completed.evidence);
        const actualSeal=await inspect();
        if(actualSeal?.sealSha256!==workspace.sealSha256||completed.financialBeforeHash!==completed.financialAfterHash)
          throw Error('PUBLIC_10A_DATASET_OR_EFFECTS_CHANGED');
        // The labels' seal preimage and actual synthetic contributor IDs
        // stay in this restricted private capture, never in the app or report.
        const selection=completed.evidence.selectionCoverage;
        const {selectionCoverage:_privateSelection,...artifacts}=completed.evidence;
        capture.record({turnId:'migration/'+entry.caseId+'/'+row.turn,scenarioId:entry.caseId,fixtureId:row.fixture.id,
          ...completed,evidence:{...artifacts,
          effects:{...artifacts.effects,...(readOnlyAttestation?{readOnlyAttestation}:{})},request:{...artifacts.request,dataset:actualSeal.dataSet,
          datasetSeal:actualSeal.sealSha256,fixtureSha256:row.fixture.sha256},
          ...(selection&&seal&&row.expected.selection!==undefined?{selectionCoverage:{selection,seal}}:{})}});
        observedTurns++;
        const route=completed.evidence.stageJournal.localRouteTrace;
        const view=completed.evidence.stageJournal.verifiedSavedView===true;
        const question=!route&&!view&&possiblePublic10aClarification(completed)?
          await within(db=>inspectPublic10aClarification(db,config.wrappingKey,completed,pendingQuestion),true):null;
        const diagnostic=public10aCapturedBlocker(completed.evidence,!!question);
        if(!route&&!view&&!question){notes.push({caseId:entry.caseId,turn:row.turn,outcome:'BLOCKED',reason:'NO_VERIFIED_LOCAL_ROUTE',diagnostic});priorBlocked=true;continue;}
        pendingQuestion=question;
        if(route)localRouteTurns++;
        prior=payload;
        seen.set(payload.id,{body:payload,reply:completed.evidence.visibleResponse.body});
        const checks=recognitionLegacyAssertions(row,completed.evidence.visibleResponse.body);
        const failed=checks.filter(check=>check.status==='FAIL').map(check=>check.id);
        notes.push({caseId:entry.caseId,turn:row.turn,outcome:failed.length?'LEGACY_ASSERTIONS_FAIL':'CAPTURED_NOT_GRADED',
          ...(route?{route:route.path}:{reason:question?'VERIFIED_CLARIFICATION_ONLY':'VERIFIED_SAVED_VIEW_PRESENTATION_ONLY'}),oldChecks:checks.length,failed,...(diagnostic?{diagnostic}:{})});
      }
    }
    const index=capture.finish();
    assert.equal(attempts,0);
    if(JSON.stringify(target())!==JSON.stringify(identity))throw Error('PUBLIC_10A_TARGET_CHANGED');
    return {version:'cashneuro-public-10a-runtime/1',target:identity,paidCalls:0,observedTurns,localRouteTurns,standardInventory,selectedDatasetInventory,
      dataset:{kind:workspace.dataSet,operations:workspace.workspaceTotal},
      preflight:{kind:'authenticated_ui_neutral_context',globalRevision,measurementStartedAfter:true},admission:'BLOCKED',outcomes:notes,
      evidence:{manifestPath,manifestSha256,capturePath,indexSha256:index.sha256}};
  }finally{try{await app?.close();}finally{await pg.close();}}
}
try{
  console.log(JSON.stringify(await run(process.argv.slice(2)),null,2));
}catch(error){
  // Do not export synthetic amounts, auth/database identifiers, raw HTTP or
  // credentials even on a failed fixture or server invariant.
  const reason=error instanceof Error&&/^(?:PUBLIC_10A|ACCEPTANCE|OFFLINE_RECOGNITION)_[A-Z0-9_]+$/u.test(error.message)?
    error.message:'PUBLIC_10A_RUNTIME_UNAVAILABLE';
  console.error(JSON.stringify({version:'cashneuro-public-10a-runtime/1',admission:'BLOCKED',reason}));
  process.exitCode=1;
}
