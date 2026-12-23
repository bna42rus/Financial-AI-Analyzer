import {recognitionStructuredPreviewSchemaReady} from './analyzer-recognition-structured-preview-schema.ts';
import {explicitlyRequestsRuleMatchPopulation,recognitionStructuredCatalogueNode,resolveRecognitionStandaloneCatalogueChange,cataloguePreviewVersion,explicitRecognitionCatalogueChange,recognitionCataloguePreviewNode,resolveCataloguePreview} from './analyzer-recognition-proposal-catalog.ts';
import {explicitRecognitionFixedProposal,recognitionFixedProposalNode,selectedProposalRelation,isRelationSelectionParent,type RelationSelectionKind,type SelectedProposal} from './analyzer-recognition-selected-proposal.ts';
import {compileOwnedFixedSelectionChange} from './assistant-changes.ts';
import {recognitionRuleMatchPopulation,isCataloguePreviewVersion,recognitionStructuredCataloguePreview,recognitionFixedProposalPreview,recognitionRelationProposalPreview} from './analyzer-recognition-read-contract.ts';
/** Internal, non-mutating proposal preparation. Does not stage an action,
 * mint a confirmable ID, publish a C10, or assert acceptance. A caller must
 * use it only in its authenticated workspace transaction. */
import type {PoolClient} from 'pg';
import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {ChangeError,compileAssistantChange,parseAssistantChange,type AssistantChange,type ChangeCatalog} from '../../../packages/analyzer/src/assistant-changes.ts';
import {calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import {recognitionProposalPolicy} from './analyzer-recognition-proposal-policy.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {compileRecognitionPlan,recognitionStepDescriptor,type SealedRecognitionPlan} from './analyzer-recognition-plan.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {recognitionDigest,recognitionWire,freezeRecognitionValue,type JsonObject} from './analyzer-recognition-wire.ts';
import {isAuthenticatedRecognitionPublication,snapshotProof,type recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,recognitionCheckpointVersion,recognitionHasUnfilteredLedgerScope,type RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {recognitionOperationListLocator,recognitionOperationListVersion,type RecognitionOperationListAnswer} from './analyzer-recognition-ledger-operation-list.ts';
import {parseIntent,lockExistingFinanceWorkspace} from './finance.ts';
import {readRecognitionStatementDependencies} from './analyzer-recognition-statement-dependencies.ts';
import {analyzerCycle} from './analyzer.ts';

type Reader=ReturnType<typeof recognitionPublicationReader>;
// A closed assignment grammar, not test sentences. A quoted label is used
// only in its declared field; catalog names are resolved later under SQL.
// A sequence is accepted only when every byte belongs to a proved field,
// separator or the one explicit operation-list scope.
const names={'комментарий':'comment','название магазина':'merchant','категорию':'categoryName','подкатегорию':'subcategoryName',
 'контрагента':'counterpartyName','участие в аналитике':'inclusion','просьбу о проверке':'reviewRequested'} as const;
const inclusion={'включить':'include','исключить':'exclude','по настройкам счёта':'default'} as const;
const verb='(?:установи(?:ть)?|задай|задать|поставь|поставить)',target='для (?:всех )?операций из (?:последнего|предыдущего) (?:ответа|списка)';
const before=new RegExp('^'+target+' +'+verb+' +(.+?)[.!]?$(?![\\s\\S])','iu');
const after=new RegExp('^'+verb+' +(.+?) +'+target+'[.!]?$(?![\\s\\S])','iu');
const fields=new RegExp('('+Object.keys(names).join('|')+') +«([^«»\\r\\n]+)»','iyu');
const separator=/(?: *, *| +и +)/yu;
export function explicitRecognitionSelectionAssignment(text:string){
 if(text.length>2400||/[\r\n]/u.test(text))return null;
 const input=(before.exec(text)??after.exec(text))?.[1];if(!input)return null;
 const patch:Record<string,string|boolean>={};let at=0;
 while(at<input.length){
  fields.lastIndex=at;const f=fields.exec(input);if(!f)return null;
  const field=names[f[1]!.toLocaleLowerCase('ru-RU') as keyof typeof names],literal=f[2]!;
  if(!field||Object.hasOwn(patch,field))return null;
  if(field==='inclusion'){
   const k=literal.toLocaleLowerCase('ru-RU');if(!Object.hasOwn(inclusion,k))return null;patch[field]=inclusion[k as keyof typeof inclusion];
  }else if(field==='reviewRequested'){
   const k=literal.toLocaleLowerCase('ru-RU');if(k!=='да'&&k!=='нет')return null;patch[field]=k==='да';
  }else patch[field]=literal;
  at=fields.lastIndex;if(at===input.length)break;
  separator.lastIndex=at;if(!separator.test(input)||separator.lastIndex===input.length)return null;at=separator.lastIndex;
 }
 try{return parseAssistantChange({kind:'answer_operations',patch}) as Extract<AssistantChange,{kind:'answer_operations'}>;}catch{return null;}
}
export function recognitionSelectionAssignmentNode(text:string){
 const c=explicitRecognitionSelectionAssignment(text);if(!c)return null;
 return {id:'change-selected-operations',action:'propose_change',subject:'change',operation:'answer_operations',visible:true,proof:'true' as const,
  parameters:{'change.patch':Object.fromEntries(Object.entries(c.patch).map(([k,v])=>['change.patch.'+k,v]))},requestedOutputs:[recognitionResultKey]};
}
/** Build the existing Plan/10 from the independently parsed full current source,
 * not user/model JSON. This grants no read, draft or confirmation by itself. */
export const compileRecognitionSelectionAssignment=(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget)=>[recognitionRelationProposalPreview,recognitionFixedProposalPreview].includes(String(basis.proposalPreview))?Promise.resolve(null):compilePreviewPlan(source,basis,budget,false);
export const compileRecognitionProposalPreview=(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget)=>compilePreviewPlan(source,basis,budget,isCataloguePreviewVersion(basis.proposalPreview));
async function compilePreviewPlan(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,catalogue:boolean){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis))return null;
 const fixed=basis.proposalPreview===recognitionFixedProposalPreview,relation=basis.proposalPreview===recognitionRelationProposalPreview;
 const structured=basis.proposalPreview===recognitionStructuredCataloguePreview;
 if(Object.hasOwn(basis,'ruleMatchPopulation')&&(!structured||basis.ruleMatchPopulation!==recognitionRuleMatchPopulation||!explicitlyRequestsRuleMatchPopulation(source.evidence.text)))return null;
 const prove=structured?(text:string)=>recognitionStructuredCatalogueNode(text,source,budget):catalogue?recognitionCataloguePreviewNode:fixed||relation?recognitionFixedProposalNode:recognitionSelectionAssignmentNode;
 const node=prove(source.evidence.text);if(!node||catalogue&&!structured&&cataloguePreviewVersion(explicitRecognitionCatalogueChange(source.evidence.text)!)!==basis.proposalPreview)return null;
 if(fixed||relation){const c=explicitRecognitionFixedProposal(source.evidence.text);if(!c||relation!==!!selectedProposalRelation(c))return null;}
 const isCurrent=(frame:typeof source.frame)=>isIssuedRecognitionExtractionSource(source)&&source.frame.requestId===frame.requestId&&
  source.frame.sourceDigest===frame.sourceDigest&&source.frame.basisDigest===frame.basisDigest;
 const compiled=await compileRecognitionPlan({basis,requestId:source.frame.requestId,sourceDigest:source.frame.sourceDigest,nodes:[node],bindings:[]},{
  current:async frame=>isCurrent(frame),verifyNode:async(n,d,frame)=>isCurrent(frame)&&d.owner==='proposal:'+node.operation&&d.adapter==='proposal'&&
   same(n,prove(source.evidence.text)),verifyBinding:async()=>false,
 },budget);
 return compiled.envelope??null;
}
const stable=['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision','globalRevision','globalScope','globalSnapshotDigest','timezone','anchorAt','periodStart'] as const;
export async function prepareRecognitionSelectionAssignment(db:PoolClient,reader:Reader,plan:SealedRecognitionPlan,source:RecognitionExtractionSource,budget:RecognitionWorkBudget,authorize?:(db:PoolClient)=>Promise<void>){
 const live=()=>isIssuedRecognitionExtractionSource(source)&&source.frame.requestId===plan.requestId&&source.frame.sourceDigest===plan.sourceDigest&&source.frame.basisDigest===plan.basisDigest;
 if(!live()||plan.bindings.length||plan.nodes.length!==1||plan.plan.steps.length!==1||plan.registryHash!==recognitionWire.registryHash)return null;
 const step=plan.plan.steps[0]!,descriptor=recognitionStepDescriptor(plan,step),text=source.evidence.text,node=recognitionSelectionAssignmentNode(text),c=explicitRecognitionSelectionAssignment(text);
 if(descriptor.owner!=='proposal:answer_operations'||descriptor.adapter!=='proposal'||!recognitionProposalPolicy('answer_operations')?.fixedSelectionRequired||!node||!c||
  !same(plan.nodes[0],node)||!same(plan.plan.outputs,[{ref:node.id,output:recognitionResultKey}])||!same(step.inputs,node.parameters))return null;
 const gate=await currentDraftParent(db,reader,plan,text,live,true);if(!gate)return null;
 const selectedGate=await readFixedSelection(db,reader,gate,live,budget,authorize);if(!selectedGate)return null;
 const {ownerId,pin,parent,selected,dependencies,rowsSelected}=selectedGate;
 // Only load tables needed by the proved field roles; do not send catalog
 // IDs or selected operations to a model. Native matching rejects ambiguity.
 const catalog:ChangeCatalog={accounts:[],categories:[],counterparties:[],rules:[],budgets:[]};
 if(c.patch.categoryName!==undefined){
  catalog.categories=(await db.query<ChangeCatalog['categories'][number]>(`SELECT id,name,parent_id AS "parentId",role,hidden FROM finance.category
   WHERE user_id=$1 AND NOT hidden ORDER BY id LIMIT 1001 FOR SHARE`,[ownerId])).rows;
  if(catalog.categories.length>1000)return null;
 }
 if(c.patch.counterpartyName!==undefined){
  catalog.counterparties=(await db.query<ChangeCatalog['counterparties'][number]>(`SELECT id,name FROM finance.counterparty
   WHERE user_id=$1 AND merged_into_id IS NULL ORDER BY id LIMIT 1001 FOR SHARE`,[ownerId])).rows;
  if(catalog.counterparties.length>1000)return null;
 }
 let proposal:ReturnType<typeof compileAssistantChange>;
 try{proposal=compileAssistantChange(c,catalog,{newId:plan.requestId,sourceAnswerId:pin.head,operationIds:selected,parseRubles:calculatorRublesMinor});}
 catch(e){if(e instanceof ChangeError)return null;throw e;}
 if(c.patch.categoryName!==undefined){
  const patch=proposal.intent.patch as {categoryId:string;subcategoryId:string|null};
  const root=catalog.categories.find(row=>row.id===patch.categoryId),leaf=patch.subcategoryId===null?undefined:catalog.categories.find(row=>row.id===patch.subcategoryId);
  if(!root||root.parentId!==null||patch.subcategoryId!==null&&(!leaf||leaf.parentId!==root.id)||rowsSelected.some(op=>
    !['expense','income','neutral','unresolved'].includes(op.role)||['expense','income'].includes(op.role)&&
    [root,...(leaf?[leaf]:[])].some(cat=>cat.role!=='both'&&cat.role!==op.role)))return null;
 }
 const statementFiles=[...await readRecognitionStatementDependencies(db,ownerId,pin.head)].sort();
 if(!live()||!statementFiles.length||recognitionDigest(statementFiles)!==parent.statementDependencyDigest)return null;
 return freezeRecognitionValue({lineage:{dependencies,statementFiles},proposal,mode:'draft_only' as const,requiresConfirmation:true as const,
  parent:pin,sourceDigest:plan.sourceDigest,planDigest:plan.planDigest,populationDigest:recognitionDigest(selected)});
}

async function readFixedSelection(db:PoolClient,reader:Reader,gate:NonNullable<Awaited<ReturnType<typeof currentDraftParent>>>,
 live:()=>boolean,budget:RecognitionWorkBudget,authorize?:(db:PoolClient)=>Promise<void>){
 const {ownerId,pin,parent,operationCount,fact}=gate;
 // A dependency set can be wider than the selected transactions. Accept it
 // ONLY when its sorted owner-scoped physical IDs independently reproduce
 // the signed exact operation population. A linked superset remains blocked.
 const dependencyRows=(await db.query<{id:string}>(`SELECT transaction_id AS id FROM finance.analyzer_dependency
   WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id LIMIT 1001 FOR SHARE`,[ownerId,pin.head])).rows;
 const dependencies=dependencyRows.map(r=>r.id);
 if(!dependencies.length||dependencies.length>1000||recognitionDigest(dependencies)!==parent.transactionDependencyDigest)return null;
 // Only the nominal application reader reopens the exact operation subset; expanded lineage is preserved separately.
 const selected=parent.expected.applicationOperationList?
  (authorize?await reader.readApplicationOperationSelection(db,pin,authorize):null):dependencies;
 if(!selected||!selected.length||selected.length!==operationCount||selected.length>50||new Set(selected).size!==selected.length||
  !selected.every(id=>dependencies.includes(id))||recognitionDigest(selected)!==fact.provenance.populationDigest)return null;
 const rowsSelected=(await db.query<{id:string;role:string}>(`SELECT t.id,t.semantics->'role'->>'value' AS role FROM finance.transaction t
   WHERE t.user_id=$1 AND t.id=ANY($2::uuid[]) AND t.merged_into_id IS NULL ORDER BY t.id FOR SHARE`,[ownerId,selected])).rows;
 budget.tick(selected.length+dependencies.length+1);
 if(!same(rowsSelected.map(r=>r.id),selected)||!live())return null;
 return {ownerId,pin,parent,selected,dependencies,rowsSelected};
}

async function currentDraftBase(db:PoolClient,reader:Reader,plan:SealedRecognitionPlan,text:string,live:()=>boolean,selectedDraft:boolean){
 const b=plan.basis,pin={version:recognitionCheckpointVersion,head:b.checkpointHead,mac:b.checkpointMac};
 if(!isRecognitionCheckpoint(pin)||pin.head===plan.requestId||!recognitionHasUnfilteredLedgerScope(b)||b.globalScope!=='unfiltered'||b.certificate!==recognitionDigest(null)||
  typeof b.ownerId!=='string'||typeof b.chatId!=='string'||typeof b.chatEpoch!=='string'||typeof b.generation!=='string'||typeof b.asOf!=='string')return null;
 const {ownerId,chatId,chatEpoch,generation}=b;
 // Check the *pre-existing* authenticated SQL actor before any workspace helper.
 if((await db.query(`SELECT 1 WHERE current_user='finance_api' AND current_setting('app.user_id',true)=$1`,[ownerId])).rowCount!==1)return null;
 const workspace=await lockExistingFinanceWorkspace(db,ownerId);
 if(workspace?.generation!==generation||workspace.revision!==b.dataRevision)return null;
 const {rows}=await db.query(`SELECT a.conversation,c.erasure_revision::text AS erase,s.epoch::text AS access,p.timezone FROM finance.assistant_conversation a
  JOIN finance.analyzer_chat c ON (c.user_id,c.id,c.epoch)=(a.user_id,a.chat_id,a.chat_epoch)
  JOIN identity.security_state s ON s.user_id=a.user_id JOIN finance.assistant_profile p ON p.user_id=a.user_id
  WHERE current_user='finance_api' AND current_setting('app.user_id',true)=$1 AND a.user_id=$1 AND a.chat_id=$2 AND a.chat_epoch=$3 AND a.generation=$4 FOR SHARE OF a,c,p,s`,[ownerId,chatId,chatEpoch,generation]);
 if(rows.length!==1||!same(rows[0].conversation,pin)||rows[0].erase!==b.erasureRevision||rows[0].access!==b.accessRevision||rows[0].timezone!==b.timezone)return null;
 // “Последний ответ” cannot silently select an older list after an intervening response.
 // Exclude only the current child, so an idempotent read can reproduce its original operand.
 if(selectedDraft&&(/(?:последнего|предыдущего) ответа[.! ]*$/iu.test(text)||/^для (?:всех )?операций из (?:последнего|предыдущего) ответа /iu.test(text))){
  const latest=(await db.query('SELECT id FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2 AND id<>$3 ORDER BY created_at DESC,id DESC LIMIT 1',[ownerId,chatId,plan.requestId])).rows[0];
  if(latest?.id!==pin.head)return null;
 }
 const cycle=await analyzerCycle(db,ownerId);
 if(!cycle||cycle.startExact!==b.periodStart||cycle.anchorExact!==b.anchorAt)return null;
 const parent=await reader.readPublicationHead(db,pin);
 if(!parent||!same(parent.checkpoint,pin)||!parent.currentLedgerWindowPolicy||!isAuthenticatedRecognitionPublication(parent)||!live()||
  !stable.every(k=>Object.hasOwn(b,k)&&b[k]===parent.recordedBasis[k])||parent.recordedBasis.certificate!==recognitionDigest(null)||parent.callState||
  !Number.isFinite(Date.parse(b.asOf))||!(Date.parse(parent.recordedAt)<=Date.parse(b.asOf)))return null;
 await reader.guardGlobal(db,parent.expected,parent.inputGlobal);
 return {ownerId,pin,parent};
}
async function currentDraftParent(db:PoolClient,reader:Reader,plan:SealedRecognitionPlan,text:string,live:()=>boolean,selectedDraft:boolean){
 const base=await currentDraftBase(db,reader,plan,text,live,selectedDraft);if(!base)return null;
 const {ownerId,pin,parent}=base;
 if(!await reader.ownedChoiceDisclosureCurrent(db,parent)||!live())return null;
 const a=parent.stored.reply.answer as RecognitionOperationListAnswer,e=parent.stored.staged.execution,root=e?.outputs[0],out=root?.outputs[0],fact=out?.fact;
 if(a.mode!=='deterministic'||a.operationList?.version!==recognitionOperationListVersion||e?.status!=='ok'||e.outputs.length!==1||root?.outputs.length!==1||
   out?.key!==recognitionResultKey||fact?.quality!=='exact'||fact.referenceEligible||fact.type!=='display_result'||fact.role!=='display'||
   fact.provenance.locator!==recognitionOperationListLocator||fact.provenance.source!=='workspace_ledger'||fact.provenance.flow!=='operation_contributions'||
   !same(fact.value,a.operationList)||!a.operationList.rows.length||fact.provenance.dependencyDigest!==parent.transactionDependencyDigest)return null;
 return {ownerId,pin,parent,operationCount:a.operationList.rows.length,fact};
}
export async function prepareRecognitionCatalogueAssignment(db:PoolClient,reader:Reader,plan:SealedRecognitionPlan,source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const live=()=>isIssuedRecognitionExtractionSource(source)&&source.frame.requestId===plan.requestId&&source.frame.sourceDigest===plan.sourceDigest&&
  source.frame.basisDigest===plan.basisDigest&&recognitionDigest(plan.basis)===plan.basisDigest;
 if(!live()||(!isCataloguePreviewVersion(plan.basis.proposalPreview)||plan.basis.proposalPreview===recognitionStructuredCataloguePreview)||plan.bindings.length||plan.nodes.length!==1||plan.plan.steps.length!==1||plan.registryHash!==recognitionWire.registryHash)return null;
 const text=source.evidence.text,c=explicitRecognitionCatalogueChange(text),node=recognitionCataloguePreviewNode(text),step=plan.plan.steps[0]!,d=recognitionStepDescriptor(plan,step);
 if(!c||!node||plan.basis.proposalPreview!==cataloguePreviewVersion(c)||d.owner!=='proposal:'+c.kind||d.adapter!=='proposal'||!same(plan.nodes[0],node)||!same(step.inputs,node.parameters)||!same(plan.plan.outputs,[{ref:node.id,output:recognitionResultKey}]))return null;
 const gate=await currentDraftParent(db,reader,plan,text,live,false);if(!gate)return null;
 budget.tick(1);
 if(typeof plan.basis.timezone!=='string'||typeof plan.basis.asOf!=='string'||typeof plan.basis.chatId!=='string'||typeof plan.basis.generation!=='string'||typeof plan.basis.dataRevision!=='string')return null;
 const result=await resolveCataloguePreview(db,gate.ownerId,plan.requestId,c,plan.basis.timezone,plan.basis.asOf,{chatId:plan.basis.chatId,generation:plan.basis.generation,dataRevision:plan.basis.dataRevision});
 // Current catalogue-only scope. No ledger row is attributed as a selected operand.
 return result&&live()?freezeRecognitionValue({...result,version:cataloguePreviewVersion(c) as ReturnType<typeof cataloguePreviewVersion>,parent:gate.pin,lineage:{dependencies:[] as string[],statementFiles:[] as string[]}}):null;
}

/** The native compiler reuses the existing graph-aware operation rules, with
 * the exact signed list IDs supplied by our current authenticated reader.
 * Bounded graph materialization is needed for link and identity validation,
 * but it cannot enlarge the selected set or emit a financial receipt. */
async function fixedProposalCatalog(db:PoolClient,owner:string,c:SelectedProposal){
 const catalog:ChangeCatalog={accounts:[],categories:[],counterparties:[],rules:[],budgets:[]};
 const categories=['split_purchase','categorize_purchases','similar_purchase_category','selected_shop_rule'].includes(c.kind)||c.kind==='remember_answer'&&c.assignments.categoryName!==undefined;
 const parties=c.kind==='register_selected_counterparty'||c.kind==='remember_answer'&&c.assignments.counterpartyName!==undefined;
 const rules=['apply_rule','register_selected_counterparty','selected_shop_rule','remember_answer'].includes(c.kind);
 if(categories)catalog.categories=(await db.query('SELECT id,name,parent_id AS "parentId",role,hidden FROM finance.category WHERE user_id=$1 ORDER BY id LIMIT 1001 FOR SHARE',[owner])).rows;
 if(parties)catalog.counterparties=(await db.query('SELECT id,name FROM finance.counterparty WHERE user_id=$1 AND merged_into_id IS NULL ORDER BY id LIMIT 1001 FOR SHARE',[owner])).rows;
 if(rules)catalog.rules=(await db.query('SELECT id,name,enabled,priority,conditions,assignments FROM finance.rule WHERE user_id=$1 ORDER BY id LIMIT 1001 FOR SHARE',[owner])).rows;
 if(Object.values(catalog).some(rows=>rows.length>1000))return null;
 return catalog;
}
async function currentRelationSelection(db:PoolClient,reader:Reader,plan:SealedRecognitionPlan,text:string,live:()=>boolean,
 budget:RecognitionWorkBudget,kind:RelationSelectionKind,authorize?:(db:PoolClient)=>Promise<void>){
 const base=await currentDraftBase(db,reader,plan,text,live,true);if(!base||!authorize)return null;
 const {ownerId,pin,parent}=base;
 if(!isRelationSelectionParent(parent.expected))return null;
 const w=await reader.readApplicationRelationSelection(db,pin,authorize,kind);
 const sorted=(ids:readonly string[],cap:number)=>Array.isArray(ids)&&ids.length>0&&ids.length<=cap&&ids.every((id,i)=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)&&(i===0||ids[i-1]!<id));
 if(!w||w.kind!==kind||!sorted(w.selected,50)||!sorted(w.dependencies,1000)||!sorted(w.statementFiles,1000)||
  recognitionDigest(w.selected)!==w.populationDigest||recognitionDigest(w.dependencies)!==parent.transactionDependencyDigest||
  recognitionDigest(w.statementFiles)!==parent.statementDependencyDigest||!w.selected.every(id=>w.dependencies.includes(id))||!live())return null;
 // Read only exact current physical selected transactions; the new reader
 // already proved membership/unit and relation-specific source evidence.
 const rowsSelected=(await db.query<{id:string;role:string}>(`SELECT id,semantics->'role'->>'value' AS role FROM finance.transaction
  WHERE user_id=$1 AND id=ANY($2::uuid[]) AND merged_into_id IS NULL ORDER BY id FOR SHARE`,[ownerId,w.selected])).rows;
 budget.tick(w.selected.length+w.dependencies.length+w.statementFiles.length+1);
 if(!same(rowsSelected.map(r=>r.id),w.selected)||!live())return null;
 return {ownerId,pin,parent,selected:[...w.selected],dependencies:[...w.dependencies],rowsSelected};
}
export async function prepareRecognitionFixedProposal(db:PoolClient,reader:Reader,plan:SealedRecognitionPlan,source:RecognitionExtractionSource,budget:RecognitionWorkBudget,authorize?:(db:PoolClient)=>Promise<void>){
 const live=()=>isIssuedRecognitionExtractionSource(source)&&source.frame.requestId===plan.requestId&&source.frame.sourceDigest===plan.sourceDigest&&
  source.frame.basisDigest===plan.basisDigest&&recognitionDigest(plan.basis)===plan.basisDigest;
 if(!live()||![recognitionFixedProposalPreview,recognitionRelationProposalPreview].includes(String(plan.basis.proposalPreview))||plan.bindings.length||plan.nodes.length!==1||plan.plan.steps.length!==1||plan.registryHash!==recognitionWire.registryHash)return null;
 const text=source.evidence.text,c=explicitRecognitionFixedProposal(text),node=recognitionFixedProposalNode(text),step=plan.plan.steps[0]!,d=recognitionStepDescriptor(plan,step);
 if(!c||!node||d.owner!=='proposal:'+c.kind||d.adapter!=='proposal'||!same(plan.nodes[0],node)||!same(step.inputs,node.parameters)||!same(plan.plan.outputs,[{ref:node.id,output:recognitionResultKey}]))return null;
 const relation=selectedProposalRelation(c);
 if(!!relation!==(plan.basis.proposalPreview===recognitionRelationProposalPreview))return null;
 const bound=relation?await currentRelationSelection(db,reader,plan,text,live,budget,relation,authorize):await (async()=>{
  const gate=await currentDraftParent(db,reader,plan,text,live,true);return gate?readFixedSelection(db,reader,gate,live,budget,authorize):null;
 })();if(!bound)return null;
 const {ownerId,pin,parent,selected,dependencies,rowsSelected}=bound;
 // These existing helpers materialize an owner graph. Cap each dimension
 // before doing that work; immutable observations have SELECT, not UPDATE,
 // rights. Never use FOR SHARE on source_observation; the workspace lock,
 // immutable FK/identity and exact sealed revision provide the fence.
 const counts=(await db.query<{n:number}>(`SELECT count(*)::int AS n FROM (
  SELECT id FROM finance.transaction WHERE user_id=$1 LIMIT 1001
 ) a UNION ALL SELECT count(*)::int FROM (SELECT id FROM finance.source_observation WHERE user_id=$1 LIMIT 2001) b
 UNION ALL SELECT count(*)::int FROM (SELECT id FROM finance.component WHERE user_id=$1 LIMIT 2001)c
 UNION ALL SELECT count(*)::int FROM (SELECT id FROM finance.link WHERE user_id=$1 LIMIT 1001)d`,[ownerId])).rows;
 if(counts.length!==4||counts.some((r,i)=>r.n>(i===1||i===2?2000:1000)))return null;
 budget.tick(counts.reduce((sum,r)=>sum+r.n,0)+1);
 const catalog=await fixedProposalCatalog(db,ownerId,c);if(!catalog)return null;
 let p:ReturnType<typeof compileAssistantChange>;
 try{p=await compileOwnedFixedSelectionChange(db,ownerId,plan.requestId,c,pin.head,selected,catalog);}
 catch(e){if(e instanceof TypeError)return null;throw e;}
 if(!live()||p.sourceAnswerId!==null&&p.sourceAnswerId!==pin.head)return null;
 if(c.kind==='categorize_purchases'||c.kind==='remember_answer'&&c.assignments.categoryName){
  const patch=c.kind==='categorize_purchases'?p.intent.patch:(p.intent.patch as {assignments?:unknown})?.assignments;
  if(!patch||typeof patch!=='object')return null;
  const target=patch as {categoryId:string;subcategoryId:string|null};
  const root=catalog.categories.find(row=>row.id===target.categoryId),leaf=target.subcategoryId===null?undefined:catalog.categories.find(row=>row.id===target.subcategoryId);
  if(!root||root.parentId!==null||root.hidden||target.subcategoryId!==null&&(!leaf||leaf.hidden||leaf.parentId!==root.id)||rowsSelected.some(op=>
   !['expense','income'].includes(op.role)||[root,...(leaf?[leaf]:[])].some(cat=>cat.role!=='both'&&cat.role!==op.role)))return null;
 }
 const statementFiles=[...await readRecognitionStatementDependencies(db,ownerId,pin.head)].sort();
 if(!live()||!statementFiles.length||recognitionDigest(statementFiles)!==parent.statementDependencyDigest)return null;
 return freezeRecognitionValue({lineage:{dependencies,statementFiles},proposal:p,parent:pin,planDigest:plan.planDigest,populationDigest:recognitionDigest(selected)});
}

/** Separate structured opening proof. No old list, prior intent or fabricated
 * financial source. The same guard accepts either the still empty original
 * chat or, only on authenticated reopen, its exact current C10 head. */
export async function prepareRecognitionStructuredCatalogue(db:PoolClient,plan:SealedRecognitionPlan,source:RecognitionExtractionSource,budget:RecognitionWorkBudget,head?:RecognitionCheckpoint){
 const live=()=>isIssuedRecognitionExtractionSource(source)&&source.frame.requestId===plan.requestId&&source.frame.sourceDigest===plan.sourceDigest&&
  source.frame.basisDigest===plan.basisDigest&&recognitionDigest(plan.basis)===plan.basisDigest;
 const b=plan.basis;
 if(!live()||b.proposalPreview!==recognitionStructuredCataloguePreview||b.checkpointHead!==null||b.checkpointMac!==null||b.certificate!==recognitionDigest(null)||
  plan.bindings.length||plan.nodes.length!==1||plan.plan.steps.length!==1||plan.registryHash!==recognitionWire.registryHash||
  !recognitionHasUnfilteredLedgerScope(b)||b.globalScope!=='unfiltered'||typeof b.ownerId!=='string'||typeof b.chatId!=='string'||typeof b.chatEpoch!=='string'||
  typeof b.generation!=='string'||typeof b.dataRevision!=='string'||typeof b.timezone!=='string'||typeof b.asOf!=='string'||typeof b.globalRevision!=='number'||
  !Number.isFinite(Date.parse(b.asOf))||head&&(!isRecognitionCheckpoint(head)||head.head!==plan.requestId))return null;
 const text=source.evidence.text,c=resolveRecognitionStandaloneCatalogueChange(text,source,budget),node=recognitionStructuredCatalogueNode(text,source,budget),step=plan.plan.steps[0]!,d=recognitionStepDescriptor(plan,step);
 if(!c||!node||d.owner!=='proposal:'+c.kind||d.adapter!=='proposal'||!same(plan.nodes[0],node)||!same(step.inputs,node.parameters)||!same(plan.plan.outputs,[{ref:node.id,output:recognitionResultKey}]))return null;
 const {ownerId,chatId,chatEpoch,generation}=b;
 if((await db.query("SELECT 1 WHERE current_user='finance_api' AND current_setting('app.user_id',true)=$1",[ownerId])).rowCount!==1||!await recognitionStructuredPreviewSchemaReady(db))return null;
 const w=await lockExistingFinanceWorkspace(db,ownerId);if(w?.generation!==generation||w.revision!==b.dataRevision)return null;
 const rows=(await db.query(`SELECT c.erasure_revision::text AS erase,s.epoch::text AS access,p.timezone,g.snapshot,g.revision::text AS global,g.generation AS global_generation,g.invalidated
   FROM finance.analyzer_chat c JOIN identity.security_state s ON s.user_id=c.user_id
   JOIN finance.assistant_profile p ON p.user_id=c.user_id JOIN finance.analyzer_globals g ON g.user_id=c.user_id
   WHERE c.user_id=$1 AND c.id=$2 AND c.epoch=$3 FOR SHARE OF c,s,p,g`,[ownerId,chatId,chatEpoch])).rows;
 if(rows.length!==1||rows[0].erase!==b.erasureRevision||rows[0].access!==b.accessRevision||rows[0].timezone!==b.timezone||rows[0].invalidated||
  rows[0].global_generation!==generation||Number(rows[0].global)!==b.globalRevision||
  !same(snapshotProof(rows[0].snapshot,b.globalRevision),{globalSnapshotDigest:b.globalSnapshotDigest,globalScope:b.globalScope}))return null;
 const active=(await db.query('SELECT chat_epoch,generation,conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2 FOR SHARE',[ownerId,chatId])).rows;
 const messages=(await db.query('SELECT id FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2 ORDER BY created_at,id LIMIT 2',[ownerId,chatId])).rows;
 if(head?(active.length!==1||active[0].chat_epoch!==chatEpoch||active[0].generation!==generation||!same(active[0].conversation,head)||messages.length!==1||messages[0].id!==head.head):
  active.length!==0||messages.length!==0)return null;
 const cycle=await analyzerCycle(db,ownerId);if(!cycle||cycle.startExact!==b.periodStart||cycle.anchorExact!==b.anchorAt)return null;
 budget.tick(1);
 const population=Object.hasOwn(b,'ruleMatchPopulation');
 if(population&&(b.ruleMatchPopulation!==recognitionRuleMatchPopulation||c.kind!=='revise_rule_merchant'||!explicitlyRequestsRuleMatchPopulation(text)))return null;
 const result=await resolveCataloguePreview(db,ownerId,plan.requestId,c,b.timezone,b.asOf,{chatId,generation,dataRevision:b.dataRevision,structured:true,...(population?{ruleMatchBudget:budget}:{})});
 if(!result||!live()||result.proposal.sourceAnswerId!==null)return null;
 // Only valid native intent, not the model or original detection proof,
 // becomes visible. No action journal or financial state write yet.
 try{parseIntent(result.proposal.intent);}catch(e){if(e instanceof TypeError)return null;throw e;}
 if(population!==Array.isArray(result.dependencies))return null;
 return freezeRecognitionValue({...result,lineage:{dependencies:result.dependencies??[] as string[],statementFiles:[] as string[]}});
}
