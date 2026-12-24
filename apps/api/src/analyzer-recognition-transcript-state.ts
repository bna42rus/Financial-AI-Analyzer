import {readStagedExactWriter,stagedExactServingVersion} from './analyzer-recognition-staging-exact-serving.ts';
import {isDeepStrictEqual} from 'node:util';
import type {RecognitionExpenseLoanFixture} from './analyzer-recognition-expense-loan-fixture.ts';
import type {Pool,PoolClient} from 'pg';
import {recognitionWorkBudget,RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {AnalyzerState,Answer,Message} from '../../../packages/analyzer/src/types.ts';
import {isRecognitionCheckpoint,pgRevision,recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import {HttpError} from './types.ts';
import {analyzerMessageProtocolJoins,isRecognitionMessageSql,retiredRecognitionHeadSql} from './analyzer-message-protocol.ts';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import {isRecognitionApplicationRuntime,readRecognitionApplicationArchive,recognitionDeterministicRequestBinding,
 type RecognitionDeterministicBinding,type RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';

const transcriptVersion='cashneuro-recognition-transcript/1';
type Workspace=Readonly<{generation:string;revision:string}>;
type Marker={id:string;recognized:boolean;current:boolean;comparisonProtocol:boolean;applicationOperationList:boolean;applicationSemantic:boolean;applicationStated:boolean;statedMarker:string|null;stagingNative:boolean;stagingDialogue:boolean;stagingLedger:boolean;stagingExact:boolean;requestBinding:unknown;proposalPreview:boolean};
type RecognitionDisplay=Readonly<{
 version:typeof transcriptVersion;kind:'current_verified'|'historical_read_only'|'historical_unavailable';generation:string;observedRevision:string;
 presentation?:'deposit_explanation_text';
}>;
const unavailable='Сохранённый расчёт недоступен. Для актуальных сумм выполните новый расчёт.';

/** Authorized selected-chat presentation, not a financial result read API.
 * No normal R11 transcript changes, no mutation and no new transaction.
 * Called only with the still-authenticated, locked workspace from the route.
 * At most one existing active head can be verified; never scan receipts or
 * return unchecked saved recognition values, including at the same revision. */
export async function projectRecognitionTranscript<T extends AnalyzerState>(
 db:PoolClient,userId:string,workspace:Workspace,state:T,key:Uint8Array,verifyHead:boolean,provider?:AssistantProvider,expenseFixture?:RecognitionExpenseLoanFixture,amountFixture?:RecognitionExpenseLoanFixture,deterministic=false,
 syntheticViews?:Readonly<{readSyntheticLoanTerms?:true;readProtectedLedgerViews?:true;previewSessionId?:string}>,activeDeterministicBinding?:RecognitionDeterministicBinding,
 application?:Readonly<{runtime:RecognitionDeterministicRuntime;pool:Pool;sessionId?:string}>,
 stagingApplication?:Readonly<{runtime:import('./analyzer-recognition-staging-application-runtime.ts').RecognitionStagingApplicationRuntime;pool:Pool;sessionId:string}>,
):Promise<T>{
 const selected=state.chats.find(chat=>chat.messages.length);
 if(!selected?.chatEpoch)return state;
 const head=(await db.query(`SELECT c.erasure_revision::text AS "erasureRevision",s.epoch::text AS "accessRevision",p.timezone,
  CASE WHEN a.conversation->>'version'=$4 THEN a.conversation END AS conversation,
  a.chat_epoch AS "headChatEpoch",a.generation AS "headGeneration"
  FROM finance.analyzer_chat c JOIN identity.security_state s ON s.user_id=c.user_id
  LEFT JOIN finance.assistant_profile p ON p.user_id=c.user_id
  LEFT JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id)=(c.user_id,c.id)
  WHERE c.user_id=$1 AND c.id=$2 AND c.epoch=$3 AND (a.conversation->>'version'=$4 OR ${retiredRecognitionHeadSql('a')} OR EXISTS (
   SELECT 1 FROM finance.analyzer_message m JOIN finance.analyzer_task_request r ON (r.user_id,r.id)=(m.user_id,m.id)
   WHERE (m.user_id,m.chat_id)=(c.user_id,c.id) AND (r.request->'recognition'->>'publication'=$4 OR
    r.expected ? 'plannedObligationView')
  )) FOR SHARE OF c`,
 [userId,selected.id,selected.chatEpoch,recognitionCheckpointVersion])).rows[0];
 if(!head)return state;
 // Use durable request protocol to recognize these rows. A finance generation
 // reset can erase the request journal even when an unrelated message survives;
 // the owned conversation's Recognition protocol or its retirement marker,
 // plus a task-shaped record, may only redact. The SELECT above never exposes
 // a retirement marker as a candidate for opening or restoring a head.
 const markers=(await db.query<Marker>(`SELECT m.id,${isRecognitionMessageSql} AS recognized,
  COALESCE(mr.request->'recognition'->>'scopedCompoundWriter'='cashneuro-application-scoped-semantic-offline/1',false) AS "applicationSemantic",
  COALESCE(mr.expected ? 'applicationOperationList',false) AS "applicationOperationList",
  COALESCE((mr.request->'recognition') ? 'applicationStated',false) AS "applicationStated",
  (mr.request->'recognition'->>'applicationStated') AS "statedMarker",
  COALESCE(mr.request->'binding'->>'deterministicRecognition'='cashneuro-recognition-staging-native-hypothesis/1',false) AS "stagingNative",
  COALESCE(mr.request->'binding'->>'deterministicRecognition'='cashneuro-recognition-staging-hypothesis-dialogue/1',false) AS "stagingDialogue",
  COALESCE(mr.request->'binding'->>'deterministicRecognition'='cashneuro-recognition-staging-attested-ledger/1',false) AS "stagingLedger",
  COALESCE(mr.request->'binding'->>'deterministicRecognition'='${stagedExactServingVersion}',false) AS "stagingExact",mr.request->'binding' AS "requestBinding" ,
  COALESCE(mr.expected ? 'proposalPreview',false) AS "proposalPreview",
  COALESCE(mr.expected ?| ARRAY['protectedLedgerView','protectedComparisonProfile','protectedComparisonFreshTopic'],false) AS "comparisonProtocol",
  COALESCE(mr.state='completed' AND mr.chat_id=m.chat_id AND mr.chat_epoch::text=$3 AND mr.generation::text=$4 AND
   mr.expected->>'dataRevision'=$5 AND m.answer->>'generation'=$4 AND m.answer->>'revision'=$5 AND
   mr.expected->>'accessRevision'=$6 AND COALESCE(mr.expected->>'erasureRevision','0')=$7 AND mr.expected->>'timezone'=$8 AND
   NOT g.invalidated AND g.generation::text=$4 AND g.revision::text=mr.expected->>'globalRevision' AND g.snapshot=mr.input->'global',false) AS current
  FROM finance.analyzer_message m ${analyzerMessageProtocolJoins}
  LEFT JOIN finance.analyzer_globals g ON g.user_id=m.user_id
  WHERE m.user_id=$1 AND m.chat_id=$2`,
 [userId,selected.id,selected.chatEpoch,workspace.generation,workspace.revision,
  head.accessRevision,head.erasureRevision,head.timezone])).rows;
 const isRecognitionChat=head.conversation?.version===recognitionCheckpointVersion&&head.headChatEpoch===selected.chatEpoch;
 const recognitionRows=new Map(markers.filter(m=>m.recognized).map(m=>[m.id,m]));
 if(!recognitionRows.size)return state;
 let view:Readonly<Answer>|null=null,viewId:string|null=null,historical=false;
 let draftInformation:Readonly<{id:string;answer:Answer}>|null=null;
 let depositExplanationText=false;
 let loanInformation:Readonly<{id:string;answer:Answer}>|null=null;
 if(verifyHead&&isRecognitionChat&&head.headGeneration===workspace.generation&&isRecognitionCheckpoint(head.conversation)&&
    recognitionRows.has(head.conversation.head)&&pgRevision(head.erasureRevision)&&typeof head.accessRevision==='string'&&typeof head.timezone==='string'){
  const scope={ownerId:userId,chatId:selected.id,chatEpoch:selected.chatEpoch,generation:workspace.generation};
  const {recognitionPublicationReader}=await import('./analyzer-recognition-publication-reader.ts');
  const {recognitionCalendarTrust}=await import('./analyzer-recognition-ledger-window.ts');
  // The protocol column selects a verifier; it never authorizes or renders a
  // row. The DB may contain several protocol generations. Only the exact
  // nominal application capability can open an application publication and
  // its source. In particular neither an old test profile nor an HTTP flag
  // can opt into this reader by reproducing a signed row's field names.
  const app=application&&isRecognitionApplicationRuntime(application.runtime,application.pool)?application:undefined;
  const archive=app&&readRecognitionApplicationArchive(app.runtime,app.pool);
  const usesComparison=!!archive&&recognitionRows.get(head.conversation.head)?.comparisonProtocol===true;
  const readSyntheticOnly=!deterministic&&provider?.environment==='test'&&provider.policy.projectId.startsWith('test/');
  const marker=recognitionRows.get(head.conversation.head),statedMarker=marker?.statedMarker,statedHead=marker?.applicationStated===true;
  const stage=stagingApplication&&await import('./analyzer-recognition-staging-application-runtime.ts');
  const stagedApp=stage&&stagingApplication&&stage.isRecognitionStagingApplicationRuntime(stagingApplication.runtime,stagingApplication.pool)?stagingApplication:undefined;
  const nativeHead=marker?.stagingNative===true||marker?.stagingDialogue===true||marker?.stagingLedger===true||marker?.stagingExact===true;
  const stageLedger=marker?.stagingLedger&&stagedApp&&stage?stage.readRecognitionStagingLedger(stagedApp.runtime,stagedApp.pool,userId):null;
  const exact=marker?.stagingExact&&stagedApp?readStagedExactWriter(stagedApp.runtime,stagedApp.pool,userId):null;
  const currentStageBinding=marker?.stagingExact?exact?.binding??null:marker?.stagingLedger?(stageLedger?stageLedger.binding:null):nativeHead&&stagedApp?(await import('./analyzer-recognition-staging-native.ts')).recognitionStagingNativeBinding(stagedApp.runtime,stagedApp.pool,userId,marker?.stagingDialogue===true):null;
  const migrated=nativeHead&&!marker?.stagingExact&&stagedApp&&stage&&!isDeepStrictEqual(marker?.requestBinding,currentStageBinding)?
   stage.readRecognitionStagingCompatibleReceipt(stagedApp.runtime,stagedApp.pool,userId,marker?.requestBinding):null;
  const stageNativeBinding=migrated?migrated.binding:currentStageBinding;
  const statedApp=app??stagedApp;
  const statedApi=statedHead&&statedApp&&await import('./analyzer-recognition-stated-application.ts');
  const stated=statedApi&&statedApp&&statedApi.statedResourceForMarker(statedApp.runtime,statedApp.pool,userId,statedMarker);
  const reader=recognitionPublicationReader(scope,key,archive??(migrated?.archive??(stageLedger?stageLedger.archive:undefined))??recognitionCalendarTrust(provider),expenseFixture,amountFixture,
   stated?false:deterministic||!!stageNativeBinding,deterministic||syntheticViews?.readSyntheticLoanTerms===true,deterministic,undefined,undefined,deterministic,
   app?recognitionDeterministicRequestBinding(app.runtime):stageNativeBinding??activeDeterministicBinding,readSyntheticOnly,readSyntheticOnly,readSyntheticOnly,
   usesComparison||readSyntheticOnly&&syntheticViews?.readProtectedLedgerViews===true,false,false,false,false,usesComparison,stated||undefined);
  try{
   if(app&&!archive)throw new HttpError(409,'AI_STATE_CHANGED');
   const listHead=recognitionRows.get(head.conversation.head)?.applicationOperationList===true;
   if(listHead&&(!archive||!app?.sessionId||!recognitionRows.get(head.conversation.head)?.current))throw new HttpError(409,'AI_STATE_CHANGED');
   if(nativeHead&&(!stageNativeBinding||!stagedApp||!recognitionRows.get(head.conversation.head)?.current))throw new HttpError(409,'AI_STATE_CHANGED');
   if(statedHead&&(!stated||!statedApp?.sessionId||!recognitionRows.get(head.conversation.head)?.current))throw new HttpError(409,'AI_STATE_CHANGED');
   const statedSession=(statedHead&&stated||listHead||nativeHead&&stageNativeBinding)&&statedApp?.sessionId?await (async()=>{
    const {requireDeterministicRecognitionAccess}=await import('./analyzer-recognition-deterministic-runtime.ts');
    const {withNextPublicationSession,nextPublicationSessionGuard}=await import('./analyzer-next-session-latch.ts');
    if(stagedApp&&stage&&!app){const authorize=withNextPublicationSession(async()=>{},userId,stagedApp.sessionId);
     return async(c:PoolClient)=>{
      await stage.requireRecognitionStagingApplicationAccess(c,stagedApp.runtime,stagedApp.pool,userId,authorize);
      if(marker?.stagingExact&&(!exact||readStagedExactWriter(stagedApp.runtime,stagedApp.pool,userId)?.binding!==exact.binding)||marker?.stagingLedger&&!stage.readRecognitionStagingLedger(stagedApp.runtime,stagedApp.pool,userId)||
       migrated&&!stage.readRecognitionStagingCompatibleReceipt(stagedApp.runtime,stagedApp.pool,userId,marker?.requestBinding))throw new HttpError(409,'AI_STATE_CHANGED');
     };}
    if(!app?.sessionId)return undefined;
    return nextPublicationSessionGuard(withNextPublicationSession(c=>requireDeterministicRecognitionAccess(c,app.runtime,app.pool,userId),userId,app.sessionId),userId);
   })():undefined;
   if((statedHead||nativeHead)&&!statedSession)throw new HttpError(409,'AI_STATE_CHANGED');
   if(statedSession)await statedSession(db);
   const modelHead=recognitionRows.get(head.conversation.head)?.applicationSemantic===true;
   if(modelHead&&app?.sessionId&&recognitionRows.get(head.conversation.head)?.current){
    const {readApplicationSemanticPublicationLocked}=await import('./analyzer-recognition-scoped-compound-cold-read.ts');
    const {requireDeterministicRecognitionAccess}=await import('./analyzer-recognition-deterministic-runtime.ts');
    const {withNextPublicationSession}=await import('./analyzer-next-session-latch.ts');
    const authorize=withNextPublicationSession(connection=>requireDeterministicRecognitionAccess(connection,app.runtime,app.pool,userId),userId,app.sessionId);
    const opened=await readApplicationSemanticPublicationLocked(db,{runtime:app.runtime,pool:app.pool,key,ownerId:userId,
      request:{id:head.conversation.head,chatId:scope.chatId,chatEpoch:scope.chatEpoch,generation:scope.generation},authorize});
    if(opened){view=opened.reply.answer;viewId=head.conversation.head;}
   }
   const verified=modelHead?null:await reader.readPublicationHead(db,head.conversation);
   if(verified?.currentPeriodComparisonPolicy&&verified.currentLedgerWindowPolicy&&(!migrated||
    verified.stored.reply.answer.mode==='deterministic'&&verified.stored.reply.result.status==='ok'&&verified.stored.reply.result.understandingCalls===0)){
    const row=recognitionRows.get(head.conversation.head)!;
    if(row.current){
     if(app||stagedApp){
      // An active publication must still be the locked, non-cancelled task
      // in this chat; a completed journal row or a signed frame alone is not
      // an authorization to disclose it in a different access/quota cycle.
      const current=(await db.query(`SELECT 1 FROM finance.assistant_conversation a
       JOIN finance.analyzer_task_request t ON (t.user_id,t.chat_id,t.chat_epoch,t.generation)=(a.user_id,a.chat_id,a.chat_epoch,a.generation)
       WHERE a.user_id=$1 AND a.chat_id=$2 AND a.chat_epoch=$3 AND a.generation=$4
        AND a.conversation=$5::jsonb AND t.id=$6 AND t.state='completed' AND t.execution_token IS NULL AND t.execution_until IS NULL
        AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel c WHERE (c.user_id,c.request_id)=(t.user_id,t.id))
       FOR SHARE OF a,t`,[userId,selected.id,selected.chatEpoch,workspace.generation,JSON.stringify(head.conversation),head.conversation.head])).rowCount===1;
      const {analyzerCycle}=await import('./analyzer.ts');
      const cycle=current&&await analyzerCycle(db,userId);
      if(!cycle||cycle.startExact!==verified.recordedBasis.periodStart||cycle.anchorExact!==verified.recordedBasis.anchorAt)
       throw new HttpError(409,'AI_STATE_CHANGED');
     }
     if(verified.expected.protectedComparisonFreshTopic){
      // D57: a fresh exact total can have its own current statements even
      // when the parent comparison's independent authority has been revoked.
      // Reopen both with the very same C10 verifier used by same-ID replay.
      const message=selected.messages.find(m=>m.id===head.conversation.head);
      if(!app||!usesComparison||!message)throw new HttpError(409,'AI_STATE_CHANGED');
      await reader.recheckUnifiedFreshTopicReplay(db,head.conversation,verified,
       {workspace,accessRevision:head.accessRevision,erasureRevision:head.erasureRevision,timezone:head.timezone},
       message.question,recognitionWorkBudget(performance.now()+5000,()=>performance.now()));
      view=verified.stored.reply.answer;
     }else if(verified.expected.protectedLedgerView){
      view=await reader.protectedLedgerViewAnswer(db,head.conversation,verified,
       {workspace,accessRevision:head.accessRevision,erasureRevision:head.erasureRevision,timezone:head.timezone});
     }else if(verified.expected.cashInspectionView){
      // The saved-view reader reauthorizes this exact global snapshot itself.
      view=await reader.cashInspectionAnswer(db,head.conversation,verified,
       {workspace,accessRevision:head.accessRevision,erasureRevision:head.erasureRevision,timezone:head.timezone});
     }else if(verified.expected.depositExplanationView){
      view=await reader.resultExplanationAnswer(db,head.conversation,verified,
       {workspace,accessRevision:head.accessRevision,erasureRevision:head.erasureRevision,timezone:head.timezone});
      // Set only after the signed, currently authorized parent reopens.
      depositExplanationText=view.calculation?.kind==='deposit';
     }else if(verified.expected.loanScheduleView){
      view=await reader.loanScheduleAnswer(db,head.conversation,verified,
       {workspace,accessRevision:head.accessRevision,erasureRevision:head.erasureRevision,timezone:head.timezone});
     }else if(verified.expected.depositEdit){
      // A child is not standalone: reopening verifies the parent's current authority and exact one-field delta.
      if(await reader.exactNativeEditPredecessorLive(db,verified)){
       await reader.guardGlobal(db,verified.expected,verified.inputGlobal);
       view=verified.stored.reply.answer;
      }
     }else if(verified.expected.proposalPreview===(await import('./analyzer-recognition-read-contract.ts')).recognitionStructuredCataloguePreview){
      const sessionId=app?.sessionId;
      if(app&&sessionId){
       const {withNextPublicationSession}=await import('./analyzer-next-session-latch.ts');
       const authorize=withNextPublicationSession(async c=>{await (await import('./analyzer-recognition-deterministic-runtime.ts')).requireDeterministicRecognitionAccess(c,app.runtime,app.pool,userId);},userId,sessionId);
       const raw=(await db.query('SELECT request FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[userId,verified.checkpoint.head])).rows[0]?.request?.body?.text;
       if(typeof raw==='string')view=await (await import('./analyzer-recognition-proposal-output.ts')).reopenRecognitionDraft(db,reader,verified,raw,recognitionWorkBudget(performance.now()+5000),authorize);
      }
     }else if(verified.expected.ownedChoiceVersion){
      if(await reader.ownedChoiceDisclosureCurrent(db,verified)){
       await reader.guardGlobal(db,verified.expected,verified.inputGlobal);
       view=verified.stored.reply.answer;
      }
     }else if(verified.expected.loanTermsVersion){
      if(!verified.expected.loanTermsTargetDigest||await reader.loanTermsPredecessorLive(db,verified)){
       await reader.guardGlobal(db,verified.expected,verified.inputGlobal);
       view=verified.stored.reply.answer;
      }
     }else if(verified.expected.sectionChainEdit||verified.expected.sectionChainRestore){
      if(await reader.sectionChainPredecessorLive(db,verified)){
       await reader.guardGlobal(db,verified.expected,verified.inputGlobal);
       view=verified.stored.reply.answer;
      }
     }else if(verified.expected.savingsTargetEdit){
      view=await reader.savingsTargetEditAnswer(db,head.conversation,verified,
       {workspace,accessRevision:head.accessRevision,erasureRevision:head.erasureRevision,timezone:head.timezone});
     }else{
      await reader.guardGlobal(db,verified.expected,verified.inputGlobal);
      view=verified.stored.reply.answer;
     }
    }else if(!app&&!stagedApp&&!verified.expected.protectedComparisonFreshTopic&&!verified.expected.loanTermsVersion&&!verified.expected.ownedChoiceVersion&&!verified.expected.protectedLedgerView){
     view=await reader.historicalDisplay(db,head.conversation.head,verified,
      {workspace,accessRevision:head.accessRevision,erasureRevision:head.erasureRevision,timezone:head.timezone});
     historical=true;
    }
    viewId=head.conversation.head;
    if(view&&row.current&&(verified.expected.ownedChoiceStandalone&&verified.expected.ownedChoiceVersion||
      (await import('./analyzer-recognition-selected-proposal.ts')).isRelationSelectionParent(verified.expected))){
     const visible=selected.messages.filter(m=>recognitionRows.get(m.id)?.current&&recognitionRows.get(m.id)?.proposalPreview).map(m=>m.id);
     const sessionId=app?.sessionId??(readSyntheticOnly?syntheticViews?.previewSessionId:undefined);
     if(visible.length&&sessionId){
      const {withNextPublicationSession}=await import('./analyzer-next-session-latch.ts');
      const authorize=withNextPublicationSession(async c=>{if(app)await (await import('./analyzer-recognition-deterministic-runtime.ts')).requireDeterministicRecognitionAccess(c,app.runtime,app.pool,userId);},userId,sessionId);
      draftInformation=await (await import('./analyzer-recognition-proposal-output.ts')).activeRecognitionDraft(db,reader,verified,visible,authorize,recognitionWorkBudget(performance.now()+5000));
     }
    }
    if(view&&row.current&&verified.expected.loanTermsVersion){
     // The explanation preserves the actual question as head. Only give
     // back the latest independently verified text for that same question.
     const candidates=selected.messages.filter(m=>recognitionRows.get(m.id)?.current).map(m=>m.id);
     loanInformation=await reader.loanTermsActiveInformation(db,head.conversation,verified,candidates);
    }
   }
   if(statedSession)await statedSession(db);
   if(app&&readRecognitionApplicationArchive(app.runtime,app.pool)!==archive){view=null;loanInformation=null;draftInformation=null;}
  }catch(error){
   view=null;loanInformation=null;draftInformation=null;
   // A bad immutable receipt or missing authority is unavailable. SQL/infra
   // faults propagate so a broken transaction cannot return private raw data.
   if(!(error instanceof TypeError)&&!(error instanceof RecognitionWorkLimit)&&!(error instanceof HttpError&&error.status===409))throw error;
  }
 }
 const messages=selected.messages.map((m):Message&{recognitionDisplay?:RecognitionDisplay}=>{
  if(!recognitionRows.has(m.id))return m;
  const displayed=view&&m.id===viewId?view:loanInformation?.id===m.id?loanInformation.answer:draftInformation?.id===m.id?draftInformation.answer:null;
  return {id:m.id,question:m.question,createdAt:m.createdAt,actionId:null,
   answer:displayed??{mode:'unavailable',registryVersion:state.registryVersion,text:unavailable},
   recognitionDisplay:{version:transcriptVersion,kind:displayed?historical?'historical_read_only':'current_verified':'historical_unavailable',
    generation:workspace.generation,observedRevision:workspace.revision,
    ...(displayed&&!historical&&depositExplanationText?{presentation:'deposit_explanation_text' as const}:{})}};
 });
 return {...state,chats:state.chats.map(chat=>chat===selected?{...chat,messages}:chat)};
}
