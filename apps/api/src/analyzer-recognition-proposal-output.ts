import type {AssistantProposal} from '../../../packages/analyzer/src/assistant-changes.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import type {SealedRecognitionPlan} from './analyzer-recognition-plan.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {compileRecognitionProposalPreview,prepareRecognitionStructuredCatalogue,prepareRecognitionFixedProposal,prepareRecognitionCatalogueAssignment,explicitRecognitionSelectionAssignment,prepareRecognitionSelectionAssignment} from './analyzer-recognition-proposal-operand.ts';
import {recognitionDigest,freezeRecognitionValue} from './analyzer-recognition-wire.ts';

// A projection boundary for the ordinary C10 writer, not a second signature
// protocol or a financial action. The existing journal signs the complete
// result if/when its write/replay integration is enabled. Until then this
// module cannot persist a message, release a stale display or enable commit.
import {recognitionStructuredCataloguePreview,recognitionStructuredCataloguePlaceholder,type RecognitionCheckpoint,recognitionRelationProposalPreview,recognitionManagementPreview,recognitionFixedProposalPreview,isSelectionPreviewVersion,recognitionBudgetDecisionPreview,isCataloguePreviewVersion,recognitionTermsDraftOutput,recognitionCatalogueDraftOutput,recognitionPreviewStep,type RecognitionPreviewVersion,recognitionProposalDraftOutput,recognitionProposalDraftPlaceholder,validRecognitionProposalPreviewScope,recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import {isAuthenticatedRecognitionPublication} from './analyzer-recognition-publication-reader.ts';
import {issueRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {yandexCatalogWithNameEvidence} from './yandex-runtime.ts';
import {recognitionHasNoCommercialRows} from './analyzer-recognition-commercial-guard.ts';
export {recognitionProposalDraftOutput,recognitionProposalDraftPlaceholder};
const labels={categoryName:'Категория',subcategoryName:'Подкатегория',counterpartyName:'Контрагент',comment:'Комментарий',merchant:'Название магазина',inclusion:'Участие в аналитике',reviewRequested:'Просьба о проверке'} as const;
const terms={include:'Включить',exclude:'Исключить',default:'По настройкам счёта'} as const;
type Reader=ReturnType<typeof recognitionPublicationReader>;
const orderedFields=Object.keys(labels) as Array<keyof typeof labels>;
/** Stored result contains neither intent/UUIDs nor the private field values;
 * volatile display is distinct from Answer.proposal (the legacy action UI). */
export async function prepareRecognitionDraftOutput(db:PoolClient,reader:Reader,plan:SealedRecognitionPlan,source:RecognitionExtractionSource,budget:RecognitionWorkBudget,authorize?:(db:PoolClient)=>Promise<void>,currentHead?:RecognitionCheckpoint){
 if(plan.basis.proposalPreview===recognitionStructuredCataloguePreview){
  const d=await prepareRecognitionStructuredCatalogue(db,plan,source,budget,currentHead);if(!d)return null;
  const display=freezeRecognitionValue({version:recognitionStructuredCataloguePreview,mode:'draft_only' as const,fields:[] as readonly never[],
   text:'Предложение изменений. Можно проверить последствия; применение недоступно.',proposal:d.proposal});
  const record=freezeRecognitionValue<RecognitionPreviewRecord>({version:recognitionStructuredCataloguePreview,disposition:'requires_confirmation',frame:{...source.frame},parent:null,
   planDigest:plan.planDigest,populationDigest:d.bindingDigest,proposalDigest:recognitionDigest(d.proposal),displayDigest:recognitionDigest(display)});
  return freezeRecognitionValue({lineage:d.lineage,record,placeholder:{registryVersion,mode:'deterministic' as const,text:recognitionStructuredCataloguePlaceholder},display});
 }
 if(plan.basis.proposalPreview===recognitionFixedProposalPreview||plan.basis.proposalPreview===recognitionRelationProposalPreview){
  const d=await prepareRecognitionFixedProposal(db,reader,plan,source,budget,authorize);if(!d)return null;
  const version=plan.basis.proposalPreview;
  const display=freezeRecognitionValue({version,mode:'draft_only' as const,fields:[] as readonly never[],
   text:'Ознакомительный черновик: '+[d.proposal.title,...d.proposal.description].join('. ')+'. Ничего не изменено; этот черновик нельзя применить.'});
  const record=freezeRecognitionValue<RecognitionPreviewRecord>({version,disposition:'not_applicable',frame:{...source.frame},parent:d.parent,
   planDigest:plan.planDigest,populationDigest:d.populationDigest,proposalDigest:recognitionDigest(d.proposal),displayDigest:recognitionDigest(display)});
  return freezeRecognitionValue({lineage:d.lineage,record,placeholder:{registryVersion,mode:'deterministic' as const,text:recognitionProposalDraftPlaceholder},display});
 }
 if(isCataloguePreviewVersion(plan.basis.proposalPreview)){
  const d=await prepareRecognitionCatalogueAssignment(db,reader,plan,source,budget);if(!d)return null;
  const display=freezeRecognitionValue({version:d.version,mode:'draft_only' as const,fields:[] as readonly never[],
   text:'Черновик: '+[d.proposal.title,...(d.proposal.intent.kind==='rule'&&d.proposal.intent.create===true?
    ['Только для будущих операций; история не меняется',...d.proposal.description.slice(1)]:d.proposal.description)].join('. ')+'. Ничего не изменено.'});
  const record=freezeRecognitionValue<RecognitionPreviewRecord>({version:d.version,disposition:'not_applicable',frame:{...source.frame},parent:d.parent,
   planDigest:plan.planDigest,populationDigest:d.bindingDigest,proposalDigest:recognitionDigest(d.proposal),displayDigest:recognitionDigest(display)});
  return freezeRecognitionValue({lineage:d.lineage,record,placeholder:{registryVersion,mode:'deterministic' as const,text:recognitionProposalDraftPlaceholder},display});
 }
 const d=await prepareRecognitionSelectionAssignment(db,reader,plan,source,budget,authorize);
 if(!d)return null;
 const c=explicitRecognitionSelectionAssignment(source.evidence.text);if(!c)return null;
 const fields=[];
 for(const field of orderedFields){
  const value=c.patch[field];if(value===undefined)continue;
  fields.push({label:labels[field],value:field==='inclusion'?terms[value as keyof typeof terms]:typeof value==='boolean'?value?'Да':'Нет':value});
 }
 const {intent}=d.proposal;
 const count=intent.kind==='operation'?1:intent.kind==='bulk_operations'&&Array.isArray(intent.operationIds)?intent.operationIds.length:0;
 if(count<1||!fields.length||fields.length!==Object.keys(c.patch).length)return null;
 const display=freezeRecognitionValue({version:recognitionProposalDraftOutput,mode:'draft_only' as const,count,fields,
  text:`Черновик для операций из последнего списка: ${count}. `+fields.map(f=>`${f.label}: «${f.value}»`).join('; ')+'. Ничего не изменено.'});
 // Commit to all significant private parts, so a change of object/name
 // resolution, parent, exact membership or full user request changes pins.
 const record=freezeRecognitionValue<RecognitionPreviewRecord>({version:recognitionProposalDraftOutput,disposition:'not_applicable' as const,frame:{...source.frame},
  parent:d.parent,planDigest:d.planDigest,populationDigest:d.populationDigest,proposalDigest:recognitionDigest(d.proposal),displayDigest:recognitionDigest(display)});
 return freezeRecognitionValue({lineage:d.lineage,record,placeholder:{registryVersion,mode:'deterministic' as const,text:recognitionProposalDraftPlaceholder},display});
}
/** Caller must authenticate its own outer C10 receipt before calling. Stored
 * bytes are never interpreted as an authorization handle or returned directly.
 * This independent equality check is required IN ADDITION to outer C10 auth. */
export async function recheckRecognitionDraftOutput(db:PoolClient,reader:Reader,plan:SealedRecognitionPlan,source:RecognitionExtractionSource,record:unknown,budget:RecognitionWorkBudget){
 const current=await prepareRecognitionDraftOutput(db,reader,plan,source,budget);
 return current&&same(current.record,record)?current.display:null;
}

export type RecognitionPreviewRecord=Readonly<{version:RecognitionPreviewVersion;disposition:'not_applicable'|'requires_confirmation';
 frame:import('./analyzer-recognition-extraction-source.ts').RecognitionSourceFrame;parent:RecognitionCheckpoint|null;
 planDigest:string;populationDigest:string;proposalDigest:string;displayDigest:string}>;
type Verified=Awaited<ReturnType<Reader['readPublication']>>;
/** Recompute presentation only after the actual durable child receipt has
 * authenticated and locked the owner-specific placeholder + dependency set.
 * SQL actor, current conversation/list, calendar, names and immutable inputs
 * are independently rebound by the operand. No raw action is ever returned. */
export async function reopenRecognitionDraft(db:PoolClient,reader:Reader,child:Verified,text:string,budget:RecognitionWorkBudget,authorize?:(db:PoolClient)=>Promise<void>):Promise<Answer|null>{
 if(!isAuthenticatedRecognitionPublication(child)||!validRecognitionProposalPreviewScope(child.expected)||child.callState||
   !child.currentPeriodComparisonPolicy||!child.currentLedgerWindowPolicy||(child.expected.ruleMatchPopulation===undefined&&child.hasDependencies!==isSelectionPreviewVersion(child.expected.proposalPreview))||
   child.recordedBasis.ruleMatchPopulation!==child.expected.ruleMatchPopulation||child.recordedBasis.proposalPreview!==child.expected.proposalPreview||typeof child.recordedBasis.ownerId!=='string'||
   !await recognitionHasNoCommercialRows(db,child.recordedBasis.ownerId,child.checkpoint.head)||
   recognitionDigest(text)!==child.recordedSourceDigest)return null;
 const {staged,reply,proposalPreview}=child.stored;
 if(!proposalPreview||!same(Object.keys(child.stored).sort(),['proposalPreview','reply','staged'])||
   proposalPreview.version!==child.expected.proposalPreview||proposalPreview.planDigest!==staged.planDigest||
   !same(staged,{outcomes:[{id:recognitionPreviewStep(proposalPreview.version),status:'view_ready'}],execution:null,planDigest:proposalPreview.planDigest})||
   !same(reply.result,{version:recognitionCheckpointVersion,status:'ok',planDigest:staged.planDigest,replayed:false,asOfRevision:child.expected.dataRevision,
    historical:false,understandingCalls:0})||!same(reply.answer,{registryVersion,mode:'deterministic',text:child.expected.proposalPreview===recognitionStructuredCataloguePreview?recognitionStructuredCataloguePlaceholder:recognitionProposalDraftPlaceholder,
    generation:child.recordedBasis.generation,revision:child.expected.dataRevision,computedAt:child.recordedAt}))return null;
 await reader.guardGlobal(db,child.expected,child.inputGlobal);
 const src=issueRecognitionCatalogSource({requestId:child.checkpoint.head,sourceDigest:child.recordedSourceDigest,basisDigest:child.recordedBasisDigest},
  text,await yandexCatalogWithNameEvidence(db,child.recordedBasis.ownerId),budget);
 if(src.status!=='issued')return null;
 try{
  const plan=await compileRecognitionProposalPreview(src.source,child.recordedBasis,budget);
  if(!plan||plan.planDigest!==staged.planDigest)return null;
  const structured=child.expected.proposalPreview===recognitionStructuredCataloguePreview;
  const now=await prepareRecognitionDraftOutput(db,reader,plan,src.source,budget,authorize,structured?child.checkpoint:undefined);
  if(!now||!same(now.record,proposalPreview)||recognitionDigest(now.lineage.dependencies)!==child.transactionDependencyDigest||
   recognitionDigest(now.lineage.statementFiles)!==child.statementDependencyDigest)return null;
  if(structured){
   const p=(now.display as {proposal?:AssistantProposal}).proposal;
   if(!p||p.version!=='cashneuro-change-proposal/1'||p.sourceAnswerId!==null||recognitionDigest(p)!==proposalPreview.proposalDigest)return null;
   return {...reply.answer,text:now.display.text,proposal:p,
    recognitionStructuredPreview:{version:recognitionStructuredCataloguePreview,mode:'preview_only' as const}};
  }
  return {...reply.answer,text:now.display.text};
 }finally{retireRecognitionExtractionSource(src.source);}
}

/** At most one non-head display: only a visible, completed, uncancelled child
 * of the *currently* signed list. SQL is a lookup only; C10 still authenticates it. */
export async function activeRecognitionDraft(db:PoolClient,reader:Reader,parent:Verified,visible:readonly string[],
 authorize:(db:PoolClient)=>Promise<void>,budget:RecognitionWorkBudget){
 const b=parent.recordedBasis,head=parent.checkpoint;
 if(!visible.length||visible.length>100||!isAuthenticatedRecognitionPublication(parent)||typeof b.ownerId!=='string')return null;
 const {nextPublicationSessionGuard}=await import('./analyzer-next-session-latch.ts');
 const session=nextPublicationSessionGuard(authorize,b.ownerId);if(!session)return null;
 await authorize(db);await session(db);
 const row=(await db.query(`SELECT t.*,t.anchor_at::text AS "anchorExact",t.period_start::text AS "periodExact"
  FROM finance.analyzer_task_request t JOIN finance.analyzer_message m ON (m.user_id,m.id,m.chat_id)=(t.user_id,t.id,t.chat_id)
  JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation)
  WHERE a.user_id=nullif(current_setting('app.user_id',true),'') AND (a.user_id,a.chat_id,a.chat_epoch,a.generation)=($1,$2,$3,$4)
   AND a.conversation=$5::jsonb AND m.action_id IS NULL AND t.id=ANY($6::uuid[]) AND t.expected->>'proposalPreview'=ANY($7::text[])
   AND t.expected->>'checkpointHead'=$8 AND t.expected->>'checkpointMac'=$9 AND t.state='completed' AND t.execution_token IS NULL AND t.execution_until IS NULL
   AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel c WHERE (c.user_id,c.request_id)=(t.user_id,t.id))
   ORDER BY m.created_at DESC,t.id DESC LIMIT 1 FOR SHARE OF t,a,m`,
  [b.ownerId,b.chatId,b.chatEpoch,b.generation,JSON.stringify(head),visible,[recognitionProposalDraftOutput,recognitionCatalogueDraftOutput,recognitionTermsDraftOutput,recognitionBudgetDecisionPreview,recognitionFixedProposalPreview,recognitionManagementPreview,recognitionRelationProposalPreview],head.head,head.mac])).rows[0];
 if(!row)return null;
 const child=await reader.readPublication(db,row);
 const answer=await reopenRecognitionDraft(db,reader,child,row.request.body.text,budget,authorize);
 await session(db);return answer?{id:row.id as string,answer}:null;
}
