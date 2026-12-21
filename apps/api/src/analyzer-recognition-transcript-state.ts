import type {RecognitionExpenseLoanFixture} from './analyzer-recognition-expense-loan-fixture.ts';
import type {PoolClient} from 'pg';
import type {AnalyzerState,Answer,Message} from '../../../packages/analyzer/src/types.ts';
import {isRecognitionCheckpoint,pgRevision,recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import {HttpError} from './types.ts';
import {analyzerMessageProtocolJoins,isRecognitionMessageSql,retiredRecognitionHeadSql} from './analyzer-message-protocol.ts';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import type {RecognitionDeterministicBinding} from './analyzer-recognition-deterministic-runtime.ts';

const transcriptVersion='cashneuro-recognition-transcript/1';
type Workspace=Readonly<{generation:string;revision:string}>;
type Marker={id:string;recognized:boolean;current:boolean};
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
 syntheticViews?:Readonly<{readSyntheticLoanTerms?:true;readProtectedLedgerViews?:true}>,activeDeterministicBinding?:RecognitionDeterministicBinding,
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
 let depositExplanationText=false;
 let loanInformation:Readonly<{id:string;answer:Answer}>|null=null;
 if(verifyHead&&isRecognitionChat&&head.headGeneration===workspace.generation&&isRecognitionCheckpoint(head.conversation)&&
    recognitionRows.has(head.conversation.head)&&pgRevision(head.erasureRevision)&&typeof head.accessRevision==='string'&&typeof head.timezone==='string'){
  const scope={ownerId:userId,chatId:selected.id,chatEpoch:selected.chatEpoch,generation:workspace.generation};
  const {recognitionPublicationReader}=await import('./analyzer-recognition-publication-reader.ts');
  const {recognitionCalendarTrust}=await import('./analyzer-recognition-ledger-window.ts');
  // This reader is reachable only from the authorized test transcript,
  // and a private receipt still needs its signed current C10 lineage.
  const readSyntheticOnly=!deterministic&&provider?.environment==='test'&&provider.policy.projectId.startsWith('test/');
  const reader=recognitionPublicationReader(scope,key,recognitionCalendarTrust(provider),expenseFixture,amountFixture,deterministic,deterministic||syntheticViews?.readSyntheticLoanTerms===true,deterministic,undefined,undefined,deterministic,activeDeterministicBinding,readSyntheticOnly,readSyntheticOnly,readSyntheticOnly,readSyntheticOnly&&syntheticViews?.readProtectedLedgerViews===true);
  try{
   const verified=await reader.readPublicationHead(db,head.conversation);
   if(verified?.currentPeriodComparisonPolicy&&verified.currentLedgerWindowPolicy){
    const row=recognitionRows.get(head.conversation.head)!;
    if(row.current){
     if(verified.expected.protectedLedgerView){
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
    }else if(!verified.expected.loanTermsVersion&&!verified.expected.ownedChoiceVersion&&!verified.expected.protectedLedgerView){
     view=await reader.historicalDisplay(db,head.conversation.head,verified,
      {workspace,accessRevision:head.accessRevision,erasureRevision:head.erasureRevision,timezone:head.timezone});
     historical=true;
    }
    viewId=head.conversation.head;
    if(view&&row.current&&verified.expected.loanTermsVersion){
     // The explanation preserves the actual question as head. Only give
     // back the latest independently verified text for that same question.
     const candidates=selected.messages.filter(m=>recognitionRows.get(m.id)?.current).map(m=>m.id);
     loanInformation=await reader.loanTermsActiveInformation(db,head.conversation,verified,candidates);
    }
   }
  }catch(error){
   // A bad immutable receipt or missing authority is unavailable. SQL/infra
   // faults propagate so a broken transaction cannot return private raw data.
   if(!(error instanceof TypeError)&&!(error instanceof HttpError&&error.status===409))throw error;
  }
 }
 const messages=selected.messages.map((m):Message&{recognitionDisplay?:RecognitionDisplay}=>{
  if(!recognitionRows.has(m.id))return m;
  const displayed=view&&m.id===viewId?view:loanInformation?.id===m.id?loanInformation.answer:null;
  return {id:m.id,question:m.question,createdAt:m.createdAt,actionId:null,
   answer:displayed??{mode:'unavailable',registryVersion:state.registryVersion,text:unavailable},
   recognitionDisplay:{version:transcriptVersion,kind:displayed?historical?'historical_read_only':'current_verified':'historical_unavailable',
    generation:workspace.generation,observedRevision:workspace.revision,
    ...(displayed&&!historical&&depositExplanationText?{presentation:'deposit_explanation_text' as const}:{})}};
 });
 return {...state,chats:state.chats.map(chat=>chat===selected?{...chat,messages}:chat)};
}
