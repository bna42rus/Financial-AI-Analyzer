/** Supplemental free B077 operator, not a migration grade. No adapter, injected
 * observer, certificate, preselected task IDs, provider, or signed bank rows
 * are supplied to the stock application. Only unchanged public input is read. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {withPinned10AInputs} from '../../../scripts/run-recognition-public-10a.mjs';
import {recognitionLegacyAssertions} from '../../../scripts/analyzer-recognition-regression.ts';
import {loadPublic10ALedgerCases} from './recognition-public-10a-selection.ts';
import {postgresFixture} from './postgres.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor,syntheticCreditProtectedState} from './run-recognition-synthetic-credit-cohort.ts';
import {inspectPublic10aEmpty} from './recognition-public-10a-empty.ts';
import {publicDiagnosticPost,type PublicDiagnosticHttpPath} from './recognition-public-10a-loopback.ts';
import {assistantRuntimeManifest} from '../src/analyzer-assistant-manifest.ts';
import {hashPassword} from '../src/crypto.ts';
import {prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {openOperatorStatementArchive,retireOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime,recognitionDeterministicRequestBinding} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {isRecognitionCheckpoint,recognitionSavingsTargetEditVersion,recognitionSavingsAdditionsEditVersion,type RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {savingsTargetEditStoredAnswer} from '../src/analyzer-recognition-savings-target-edit-publication.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';

const digest='c6527548eb1118df348725c6909ee774fda30e31284e41aaa5ccf7a51aabfea1';
const variants=['baseline','conversational','structural','boundary'];
const ids=variants.flatMap(v=>['skipped-payments','projected-gap','price-change'].map(k=>'empty-goal-advice/goal-'+k+'-'+v));
const root=fileURLToPath(new URL('../../../',import.meta.url));
const git=(...args:string[])=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
const target=()=>{assert.equal(git('status','--porcelain','--untracked-files=normal'),'','a clean frozen checkout is required');return {sha:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}')};};
const rec=(v:unknown):Record<string,unknown>=>{assert.ok(v&&typeof v==='object'&&!Array.isArray(v));return v as Record<string,unknown>;};
const mac=/^[a-f0-9]{64}$/u;
type Body={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
type Saved={body:Body;pin:RecognitionCheckpoint;reply:NextRecognitionPublicationReply;depth:number};

export async function observeStockSavings(archiveFile:string){
 assert.ok(isAbsolute(archiveFile));const frozen=target();
 const cases=withPinned10AInputs(archiveFile,dir=>loadPublic10ALedgerCases(dir,ids,'empty_workspace').cases);
 assert.deepEqual(cases.map(c=>c.caseId),ids);assert.equal(cases.flatMap(c=>c.turns).length,20);
 for(const c of cases){assert.equal(c.blocked,null);for(const r of c.turns)assert.equal(r.fixture.sha256,digest);}
 const source=(await assistantRuntimeManifest()).sourceSha256;
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),key=randomBytes(32),port=39769,endpoint='http://127.0.0.1:'+port;
 const config:Config={profile:'finance',environment:'test',pool:pg.finance,origin:endpoint,baseURL:endpoint,
  authSecret:randomBytes(40).toString('hex'),wrappingKey:randomBytes(32)};
 const archive=openOperatorStatementArchive({sourceBank:'tbank',profileId:'empty-savings-diagnostic',verifierId:'local-only-no-bank-rows',
  keyId:'disposable-key',hash:recognitionDigest('local-only-no-bank-rows'),authority:'trusted_declaration_reader',sourceZone:'Europe/Moscow',tzdb:process.versions.tz!},key);
 let binding:ReturnType<typeof recognitionDeterministicRequestBinding>|undefined;
 let stop:(()=>Promise<void>)|undefined;
 const start=async()=>{
  const runtime=await issueRecognitionApplicationRuntime(config,archive);binding=recognitionDeterministicRequestBinding(runtime);
  try{const server=await createServer(config,undefined,runtime);
   try{assert.equal(await server.fastify.listen({host:'127.0.0.1',port}),endpoint);}catch(e){await server.close();throw e;}
   return async()=>{try{await server.close();}finally{retireRecognitionDeterministicRuntime(runtime);}};
  }catch(e){retireRecognitionDeterministicRuntime(runtime);throw e;}
 };
 const send=(path:PublicDiagnosticHttpPath,body:Record<string,unknown>,cookie?:string)=>publicDiagnosticPost(port,path,body,endpoint,cookie);
 const actor=async()=>{
  const id='synthetic-stock-savings-'+randomUUID(),email=id+'@example.test',password=randomBytes(24).toString('hex')+'!Aa';
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Offline public stock fixture',$2,true,now(),now())",[id,email]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[id+'-login',id,await hashPassword(password)]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
   VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":100}')`,[id]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
   SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',100,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id]);
  await pg.owner.query(`INSERT INTO commerce.manual_grant(id,email,term,access_type,quota_policy,reason,creator,state,user_id,activated_at)
   VALUES($1,$2,'{}','Paid','{"source":"override","limit":100}','Offline public B077 only','synthetic-test','active',$3,clock_timestamp())`,
   [id+'-grant',email,id]);
  await withinSyntheticCreditActor(pg,id,async db=>{await prepareFinance(db,id);await financeProfile(db,id,{timezone:'Europe/Moscow',followsDevice:false});});
  const signed=await send('/auth/sign-in/email',{email,password});assert.equal(signed.statusCode,200);assert.ok(signed.cookies.length);
  return {id,cookie:signed.cookies.join('; ')};
 };
 try{
  stop=await start();
  const owner=await actor(),other=await actor(),asOwner=<T>(fn:Parameters<typeof withinSyntheticCreditActor<T>>[2])=>withinSyntheticCreditActor(pg,owner.id,fn);
  const seal=await asOwner(db=>inspectPublic10aEmpty(db,owner.id,source));assert.ok(seal);
  const {generation}=seal;
  const sync=await send('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},owner.cookie);
  assert.equal(sync.statusCode,200);assert.equal(rec(sync.json()).revision,0);
  const before=await syntheticCreditProtectedState(pg),keep:Saved[]=[],report:{caseId:string;turn:number;caseAssertions:number;failed:string[];signedContinuation:boolean}[]=[];
  const assertState=async(s:Saved)=>{
   const response=await send('/finance/analyzer-state',{chatId:s.body.chatId,search:''},owner.cookie);
   assert.equal(response.statusCode,200);const value=rec(response.json());assert.equal(value.taskProtocol,'analyzer-task-protocol/2');
   assert.ok(Array.isArray(value.chats));const chat=value.chats.map(rec).find(c=>c.id===s.body.chatId);assert.ok(chat);
   assert.equal(chat.chatEpoch,s.body.chatEpoch);assert.ok(Array.isArray(chat.messages));assert.equal(chat.messages.length,s.depth);
   const messages=chat.messages.map(rec),message=messages.at(-1)!;
   for(const older of messages.slice(0,-1)){assert.equal(rec(older.recognitionDisplay).kind,'historical_unavailable');assert.equal(rec(older.answer).calculation,undefined);}
   assert.equal(message.id,s.body.id);assert.equal(message.question,s.body.text);assert.equal(rec(message.recognitionDisplay).kind,'current_verified');
   assert.deepEqual(message.answer,s.reply.answer);
  };
  for(const c of cases){
   const chatId=randomUUID(),opened=await send('/finance/analyzer-chat',{id:chatId,create:true},owner.cookie);
   assert.equal(opened.statusCode,200);const openedChat=rec(opened.json());assert.equal(openedChat.id,chatId);const chatEpoch=openedChat.chatEpoch;assert.equal(typeof chatEpoch,'string');
   let last:Saved|undefined;
   for(const row of c.turns){
    const body:Body={id:randomUUID(),chatId,chatEpoch:chatEpoch as string,generation,globalRevision:0,text:row.expected.text};
    const raw=await send('/finance/analyzer-task',body,owner.cookie);
    assert.equal(raw.statusCode,200,c.caseId+':'+row.turn);const reply=raw.json() as NextRecognitionPublicationReply;
    assert.equal(reply.id,body.id);assert.equal(reply.result.status,'ok');assert.equal(reply.result.replayed,false);
    assert.match(reply.result.planDigest??'',mac);assert.equal(reply.result.understandingCalls,0);assert.equal(reply.answer.calculation?.kind,'savings_schedule');
    const parent=last as Saved|undefined,scope={ownerId:owner.id,chatId,chatEpoch:body.chatEpoch,generation};
    const pin=await asOwner(async db=>{
     const sql=(await db.query(`SELECT t.state,t.request->'body' AS body,t.reply,a.conversation,m.answer,m.context,m.action_id,r.receipt
      FROM finance.analyzer_task_request t JOIN finance.assistant_conversation a USING(user_id,chat_id,chat_epoch,generation)
       JOIN finance.analyzer_message m ON (m.user_id,m.chat_id,m.id)=(t.user_id,t.chat_id,t.id)
       JOIN finance.assistant_run r ON (r.user_id,r.request_id)=(t.user_id,t.id)
      WHERE (t.user_id,t.id,t.chat_id,t.chat_epoch,t.generation)=($1,$2,$3,$4,$5)`,[owner.id,body.id,chatId,body.chatEpoch,generation])).rows[0];
     assert.ok(sql&&sql.state==='completed'&&isRecognitionCheckpoint(sql.conversation));assert.equal(sql.conversation.head,body.id);
     assert.deepEqual(sql.body,body);assert.equal(sql.context,null);assert.equal(sql.action_id,null);assert.deepEqual(sql.receipt.calls,[]);
     assert.ok(binding);const reader=recognitionPublicationReader(scope,config.wrappingKey,archive,undefined,undefined,true,false,false,
      undefined,undefined,false,binding);
     const record=await reader.readPublicationHead(db,sql.conversation);
     assert.ok(record);assert.equal(record.recordedSourceDigest,recognitionDigest(body.text));assert.match(record.recordedBasisDigest,mac);
     assert.equal(record.hasDependencies,false);assert.equal(record.callState,undefined);assert.deepEqual(sql.reply,record.stored.reply);assert.deepEqual(sql.answer,record.stored.reply.answer);
     if(!parent){assert.equal(record.recordedBasis.checkpointHead,null);assert.equal(record.recordedBasis.checkpointMac,null);assert.equal(record.stored.savingsTargetEdit,undefined);
      assert.deepEqual(record.stored.reply,reply);assert.equal(record.stored.staged.planDigest,reply.result.planDigest);
      assert.deepEqual(record.stored.staged.execution?.metrics,{invocations:1,materializations:0});
     }else{
      const version=c.caseId.includes('/goal-price-change-')?recognitionSavingsTargetEditVersion:recognitionSavingsAdditionsEditVersion;
      const edit=record.stored.savingsTargetEdit;assert.ok(edit);assert.equal(record.expected.savingsTargetEdit,version);assert.equal(edit.descriptor.version,version);
      assert.equal(record.recordedBasis.checkpointHead,parent.pin.head);assert.equal(record.recordedBasis.checkpointMac,parent.pin.mac);
      assert.deepEqual(edit.descriptor.parent,parent.pin);assert.equal(edit.descriptor.parentPlanDigest,parent.reply.result.planDigest);
      const {generation:_g,revision:_r,computedAt:_c,...visible}=reply.answer;
      assert.equal(edit.nativePlanDigest,reply.result.planDigest);assert.equal(edit.answerDigest,recognitionDigest(visible));
      assert.deepEqual(record.stored.staged,{outcomes:[],execution:null,planDigest:null});assert.equal(record.stored.reply.result.status,'planless');
      assert.equal(record.stored.reply.result.planDigest,null);assert.equal(sql.answer.text,savingsTargetEditStoredAnswer(version).text);assert.equal(sql.answer.calculation,undefined);
     }
     return sql.conversation as RecognitionCheckpoint;
    });
    last={body,pin,reply,depth:row.turn};await assertState(last);
    assert.deepEqual(await asOwner(db=>inspectPublic10aEmpty(db,owner.id,source)),seal);
    const checks=recognitionLegacyAssertions(row,reply);report.push({caseId:c.caseId,turn:row.turn,caseAssertions:checks.length,
     failed:checks.filter(c=>c.status!=='PASS').map(c=>c.id),signedContinuation:!!parent});
   }
   assert.ok(last);keep.push(last);
  }
  await stop();stop=undefined;stop=await start();
  for(const s of keep){
   const foreign=await send('/finance/analyzer-state',{chatId:s.body.chatId,search:''},other.cookie);assert.ok([403,404].includes(foreign.statusCode));
   const replay=await send('/finance/analyzer-task',s.body,owner.cookie);assert.equal(replay.statusCode,200);
   const r=replay.json() as NextRecognitionPublicationReply;assert.equal(r.result.replayed,true);assert.equal(r.result.understandingCalls,0);
   // A sealed correction reopens as a signed display, not as a new C09 execution.
   assert.equal(r.result.status,s.depth===2?'planless':'ok');assert.equal(r.result.planDigest,s.depth===2?null:s.reply.result.planDigest);
   assert.deepEqual(r.answer,s.reply.answer);await assertState(s);
  }
  const costs=(await pg.owner.query(`SELECT (SELECT count(*)::int FROM commerce.analyzer_request) AS calls,
   (SELECT count(*)::int FROM commerce.ai_cost_reservation) AS reservations,(SELECT count(*)::int FROM commerce.analyzer_usage) AS units`)).rows[0];
  assert.deepEqual(costs,{calls:0,reservations:0,units:0});assert.equal(await syntheticCreditProtectedState(pg),before);assert.deepEqual(target(),frozen);
  const assertions=report.reduce((n,r)=>n+r.caseAssertions,0),failed=report.reduce((n,r)=>n+r.failed.length,0);
  assert.equal(assertions,460);assert.equal(report.filter(r=>r.signedContinuation).length,8);
  return {version:'cashneuro-open-stock-savings-observation/1',target:frozen,publicBatch:'B077',fixtureSHA256:digest,
   admission:'BLOCKED',status:'OBSERVED_NOT_ACCEPTED',productionEquivalence:'NOT_ASSERTED',browser:'NOT_RUN',cases:cases.length,
   turns:report.length,signedContinuations:8,assertions,matched:assertions-failed,failed,coldHeads:keep.length,
   coldSignedDisplayOnlyHeads:keep.filter(s=>s.depth===2).length,foreignDenials:keep.length,paidCalls:0,protectedMutations:0,turnsByCase:report};
 }finally{try{if(stop)await stop();}finally{retireOperatorStatementArchive(archive);key.fill(0);await pg.close();}}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [flag,path,...extra]=process.argv.slice(2);
 if(flag!=='--package'||!path||extra.length)throw Error('usage: --package /absolute/approved.zip');
 const report=await observeStockSavings(path);console.log(JSON.stringify(report,null,2));if(report.failed)process.exitCode=1;
}
