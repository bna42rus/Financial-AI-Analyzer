import type {RecognitionGoalBudgetExecution} from './analyzer-recognition-goal-budget-execution.ts';
import {recognitionApplicationGoalBudgetEditView,recognitionApplicationGoalBudgetAdoptionView,recognitionApplicationGoalBudgetView} from './analyzer-recognition-read-contract.ts';
import type {GoalAdviceDraft} from './analyzer-recognition-goal-multi-draft.ts';
import type {ApplicationRelationSelection} from './analyzer-recognition-application-relation-selection.ts';
import {expenseEntityWindowKind} from './analyzer-recognition-exact-civil-window.ts';
import {recognitionApplicationArchiveDatabase} from './analyzer-recognition-deterministic-runtime.ts';
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {applicationOwnedAccountWindowReader,readExactRecognitionCalendarWindow,readSyntheticExactOwnedAccountCalendarWindow} from './analyzer-recognition-ledger-window.ts';
import {recognitionLocalConnectionSql} from './analyzer-recognition-local-policy.ts';
import {explicitMerchantDetailLabel,merchantBucketParent,readRecognitionMerchantBucket} from './analyzer-recognition-merchant-bucket.ts';
import {bindRecognitionProtectedSubcategory} from './analyzer-recognition-expense-category-publication.ts';
import {readRecognitionExpenseCategory} from './analyzer-recognition-expense-category-read.ts';
import {potentialRecognitionSubcategoryBreakdown} from './analyzer-recognition-subcategory-breakdown-scope.ts';
import {possibleRecognitionNamedCategoryShare} from './analyzer-recognition-named-category-share-source.ts';
import {readRecognitionOperationList,recognitionLedgerOutputChoiceAccountsDigest} from './analyzer-recognition-ledger-operation-list.ts';
import {isRecognitionLedgerOutputChoiceSelector} from './analyzer-recognition-ledger-output-choice-c06.ts';
import type {RecognitionLedgerOutputChoiceSelector} from './analyzer-recognition-ledger-output-choice-c06.ts';
import {isRecognitionCheckpoint,isRecognitionProtectedLedgerView,pgRevision,recognitionHasUnfilteredLedgerScope,recognitionProtectedSubcategoryView,recognitionProtectedCategoryComparisonView,recognitionProtectedCategoryHistoryView,recognitionProtectedExpenseEntityComparisonView} from './analyzer-recognition-read-contract.ts';
import {recognitionApplicationCausalUnionView,recognitionApplicationRelationSelectionView,recognitionApplicationScopedListView,recognitionApplicationSubcategoryView,recognitionApplicationNamedShareView,isApplicationProtectedComparisonView,isUnifiedRecognitionProtectedComparisonView,recognitionProtectedComparisonFreshTopic,recognitionUnifiedProtectedComparisonProfile,recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import type {Expected,RecognitionCheckpoint,RecognitionProtectedLedgerView} from './analyzer-recognition-read-contract.ts';
import {readRecognitionNamedCategoryShare,recognitionNamedShareLineage} from './analyzer-recognition-top-category-share.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
import type {RecognitionExactExpenseCategoryComparisonEvidence} from './analyzer-recognition-ledger-execution.ts';
import type {RecognitionAuthorizedCategoryHistoryPair} from './analyzer-recognition-publication-reader.ts';
import type {ExpenseEntityComparisonPins} from './analyzer-recognition-exact-expense-entity-comparison.ts';

const family='cashneuro-recognition-protected-ledger-view';
const version='cashneuro-recognition-protected-ledger-view/1';
const subcategoryVersion='cashneuro-recognition-protected-ledger-view/2';
export const protectedCategoryComparisonVersion='cashneuro-recognition-protected-ledger-view/3' as const;
export const protectedCategoryHistoryVersion='cashneuro-recognition-protected-ledger-view/4' as const;
export const protectedExpenseEntityComparisonVersion='cashneuro-recognition-protected-ledger-view/5' as const;
export const protectedExpenseEntityIntervalVersion='cashneuro-recognition-protected-ledger-view/6' as const;
export const protectedApplicationSubcategoryVersion='cashneuro-recognition-protected-ledger-view/7' as const;
export const protectedApplicationCausalUnionVersion='cashneuro-recognition-protected-ledger-view/11' as const;
export const protectedApplicationRelationSelectionVersion='cashneuro-recognition-protected-ledger-view/10' as const;
export const protectedApplicationScopedListVersion='cashneuro-recognition-protected-ledger-view/9' as const;
export const protectedApplicationNamedShareVersion='cashneuro-recognition-protected-ledger-view/8' as const;
export const protectedApplicationEditedBudgetVersion='cashneuro-recognition-protected-ledger-view/goal-budget-edit/1' as const;
export const protectedApplicationConfirmedBudgetVersion='cashneuro-recognition-protected-ledger-view/goal-budget-confirmation/1' as const;
export const protectedApplicationGoalBudgetVersion='cashneuro-recognition-protected-ledger-view/goal-budget/1' as const;
const viewVersion=(view:RecognitionProtectedLedgerView,range=false)=>view===recognitionApplicationGoalBudgetEditView?protectedApplicationEditedBudgetVersion:view===recognitionApplicationGoalBudgetAdoptionView?protectedApplicationConfirmedBudgetVersion:view===recognitionApplicationGoalBudgetView?protectedApplicationGoalBudgetVersion:view===recognitionApplicationCausalUnionView?protectedApplicationCausalUnionVersion:view===recognitionApplicationRelationSelectionView?protectedApplicationRelationSelectionVersion:view===recognitionApplicationScopedListView?protectedApplicationScopedListVersion:view===recognitionApplicationSubcategoryView?protectedApplicationSubcategoryVersion:view===recognitionApplicationNamedShareView?protectedApplicationNamedShareVersion:view===recognitionProtectedCategoryComparisonView?protectedCategoryComparisonVersion:
 view===recognitionProtectedCategoryHistoryView?protectedCategoryHistoryVersion:
 view===recognitionProtectedExpenseEntityComparisonView?(range?protectedExpenseEntityIntervalVersion:protectedExpenseEntityComparisonVersion):view===recognitionProtectedSubcategoryView?subcategoryVersion:version;
export const permitsRecognitionProtectedLedgerMode=(view:unknown,comparison:boolean,history:boolean,entityComparison=false)=>
 view!==recognitionApplicationGoalBudgetEditView&&view!==recognitionApplicationGoalBudgetAdoptionView&&view!==recognitionApplicationGoalBudgetView&&view!==recognitionApplicationCausalUnionView&&view!==recognitionApplicationRelationSelectionView&&view!==recognitionApplicationScopedListView&&view!==recognitionApplicationSubcategoryView&&view!==recognitionApplicationNamedShareView&&(view===recognitionProtectedCategoryComparisonView)===comparison&&(view===recognitionProtectedCategoryHistoryView)===history&&
 (view===recognitionProtectedExpenseEntityComparisonView)===entityComparison;
/** A unified reader needs its own signed profile, never one of the
 * independently issued same-shaped receipts. An old reader remains exact. */
export function permitsRecognitionProtectedLedgerProfile(view:unknown,basis:object&{protectedComparisonProfile?:unknown},unified:boolean,
 comparison:boolean,history:boolean,entityComparison:boolean,application=false){
 const marked=Object.hasOwn(basis,'protectedComparisonProfile');
 return unified?!comparison&&!history&&!entityComparison&&marked&&
  basis.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile&&(application?isApplicationProtectedComparisonView(view):isUnifiedRecognitionProtectedComparisonView(view)):
  !marked&&permitsRecognitionProtectedLedgerMode(view,comparison,history,entityComparison);
}
export const protectedLedgerViewIsStandalone=(view:RecognitionProtectedLedgerView)=>
 view===recognitionApplicationCausalUnionView||view===recognitionApplicationRelationSelectionView||view===recognitionApplicationScopedListView||view===recognitionApplicationSubcategoryView||view===recognitionApplicationNamedShareView||view==='named_expense_category_share'||view===recognitionProtectedSubcategoryView||view===recognitionProtectedCategoryComparisonView||
 view===recognitionProtectedExpenseEntityComparisonView;
export const protectedViewAllowsNoTransactions=(view:RecognitionProtectedLedgerView)=>
 view===recognitionApplicationGoalBudgetView||view===recognitionApplicationCausalUnionView||view===recognitionApplicationScopedListView||view==='ledger_total_operations'||view===recognitionProtectedCategoryComparisonView||view===recognitionProtectedCategoryHistoryView||
 view===recognitionProtectedExpenseEntityComparisonView;
export const protectedLedgerViewPlaceholder='Сохранённый просмотр финансовых данных.';
type CategoryComparisonPins=Readonly<{planDigest:string;partitionDigest:string;
 // A fresh two-element JSON tuple is materialized by the receipt issuer.
 // Deep immutability is then enforced by freezeRecognitionValue.
 roots:[...RecognitionExactExpenseCategoryComparisonEvidence['roots']];}>;
type CategoryHistoryMember=Readonly<{checkpoint:RecognitionCheckpoint;planDigest:string;manifestDigest:string;displayDigest:string}>;
type CategoryHistoryPins=Readonly<CategoryComparisonPins&{accountsDigest:string;members:[CategoryHistoryMember,CategoryHistoryMember]}>;
export type ProtectedLedgerViewReceipt=Readonly<{
 version:typeof version|typeof subcategoryVersion|typeof protectedCategoryComparisonVersion|typeof protectedCategoryHistoryVersion|
 typeof protectedApplicationEditedBudgetVersion|typeof protectedApplicationConfirmedBudgetVersion|typeof protectedApplicationGoalBudgetVersion|typeof protectedApplicationCausalUnionVersion|typeof protectedApplicationRelationSelectionVersion|typeof protectedApplicationScopedListVersion|typeof protectedExpenseEntityComparisonVersion|typeof protectedExpenseEntityIntervalVersion|typeof protectedApplicationNamedShareVersion|typeof protectedApplicationSubcategoryVersion;view:RecognitionProtectedLedgerView;
 frame:RecognitionSourceFrame;parent:RecognitionCheckpoint|null;proofDigest:string;projectionDigest:string;
 transactionsDigest:string;statementFilesDigest:string;categoryComparison?:CategoryComparisonPins;categoryHistory?:CategoryHistoryPins;
 entityComparison?:ExpenseEntityComparisonPins;
}>;
export type PreparedProtectedLedgerView=Readonly<{receipt:ProtectedLedgerViewReceipt;text:string;
 transactions:readonly string[];statementFiles:readonly string[];relationSelection?:ApplicationRelationSelection}>;
// Only fresh in-process diagnostic preparation can produce this evidence.
// A saved read-model object, including its correctly shaped digest, cannot.
const verifiedGoalBudgets=new WeakMap<PreparedProtectedLedgerView,RecognitionGoalBudgetExecution>();
type AcceptedPlanningValue=Readonly<{acceptedDigest:string;goalSubjectDigest:string;reviewDigest:string;monthlyExpenseMinor:string}>;
const verifiedAcceptedGoalBudgets=new WeakMap<PreparedProtectedLedgerView,Readonly<{value:AcceptedPlanningValue;observation:RecognitionGoalBudgetExecution;db:PoolClient;application:ApplicationSource}>>();
/** In-process evidence handed out only for a freshly revalidated confirmation
 * on the identical owner-bound transaction AND its actual active chat head.
 * A copied result, previous transaction, or historical sibling has no grant. */
export async function currentVerifiedAcceptedGoalBudget(db:PoolClient,v:PreparedProtectedLedgerView,basis:JsonObject,pin:RecognitionCheckpoint){
 return currentVerifiedAcceptedGoalBudgetForEdit(db,v,basis,pin);
}
/** Only the exact authenticated already-completed direct edit can be its own
 * readback head. This cannot mint another edit from a historical assumption. */
export async function currentVerifiedAcceptedGoalBudgetForEdit(db:PoolClient,v:PreparedProtectedLedgerView,basis:JsonObject,pin:RecognitionCheckpoint,child?:Parent){
 if(child&&(!(await import('./analyzer-recognition-publication-reader.ts')).isAuthenticatedRecognitionPublication(child)||
  child.expected.protectedLedgerView!==recognitionApplicationGoalBudgetEditView||child.expected.checkpointHead!==pin.head||child.expected.checkpointMac!==pin.mac||
  child.expected.goalBudgetParentDigest!==recognitionDigest(v.receipt)||child.recordedBasisDigest!==recognitionDigest(basis)||
  !isRecognitionCheckpoint(child.checkpoint)||child.checkpoint.head===pin.head))return null;
 const live=verifiedAcceptedGoalBudgets.get(v);
 if(!live||live.db!==db||pin.head!==v.receipt.frame.requestId||!isRecognitionCheckpoint(pin)||typeof basis.ownerId!=='string'||
  !await recognitionProtectedLedgerDatabaseCurrent(db,basis.ownerId,live.application))return null;
 const row=(await db.query<{tx:string}>(`SELECT pg_current_xact_id()::text AS tx FROM finance.assistant_conversation a
  JOIN finance.workspace w ON (w.user_id,w.generation)=(a.user_id,a.generation) JOIN finance.analyzer_chat c ON (c.user_id,c.id,c.epoch)=(a.user_id,a.chat_id,a.chat_epoch)
  JOIN identity.security_state s ON s.user_id=a.user_id JOIN finance.assistant_profile p ON p.user_id=a.user_id
  JOIN finance.analyzer_task_request t ON t.user_id=a.user_id AND (t.chat_id,t.chat_epoch,t.generation)=(a.chat_id,a.chat_epoch,a.generation)
  WHERE a.user_id=$1 AND a.user_id=current_setting('app.user_id',true) AND a.chat_id=$2 AND a.chat_epoch=$3 AND a.generation=$4 AND a.conversation=$5::jsonb
   AND w.revision::text=$6 AND s.epoch::text=$7 AND c.erasure_revision::text=$8 AND p.timezone=$9 AND t.id=$10 AND t.state='completed'
   AND t.execution_token IS NULL AND t.execution_until IS NULL AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_cancel z WHERE (z.user_id,z.request_id)=(t.user_id,t.id))
   FOR SHARE OF a,w,c,s,p,t`,[basis.ownerId,basis.chatId,basis.chatEpoch,basis.generation,JSON.stringify(child?.checkpoint??pin),basis.dataRevision,basis.accessRevision,basis.erasureRevision,basis.timezone,pin.head])).rows[0];
 return row?.tx&&(await import('./analyzer-recognition-goal-budget-execution.ts')).goalBudgetObservationMatchesTransaction(db,row.tx,live.observation)?live.value:null;
}
export type ProtectedLedgerTotalOrigin=Readonly<{selector:RecognitionLedgerOutputChoiceSelector;windowDigest:string;sum:string;count:number}>;
const plain=(o:unknown):o is Record<string,unknown>=>!!o&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
const fields=(o:unknown,keys:readonly string[]):o is Record<string,unknown>=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&
 keys.every(k=>{const d=Object.getOwnPropertyDescriptor(o,k);return !!d?.enumerable&&Object.hasOwn(d,'value');});
const digest=(v:unknown)=>typeof v==='string'&&v.length===64&&/^[0-9a-f]+$/u.test(v);
const oldReceiptFields=['version','view','frame','parent','proofDigest','projectionDigest','transactionsDigest','statementFilesDigest'] as const;
const day=(value:unknown):value is string=>typeof value==='string'&&value.length===10&&/^\d{4}-\d{2}-\d{2}$/u.test(value)&&
 value>='0001-01-01'&&Number.isFinite(Date.parse(value))&&new Date(Date.parse(value)).toISOString().slice(0,10)===value;
function protectedComparisonPinsShape(value:unknown){
 if(!fields(value,['planDigest','partitionDigest','roots'])||!digest(value.planDigest)||!digest(value.partitionDigest)||
   !Array.isArray(value.roots)||value.roots.length!==2)return false;
 const read=(root:unknown)=>{
  if(!fields(root,['rootId','window','manifestDigest','contributorDigest','transactionsDigest','statementFilesDigest'])||
    typeof root.rootId!=='string'||!(/^[a-z0-9-]{1,80}$/u).test(root.rootId)||!fields(root.window,['from','through'])||
    !day(root.window.from)||!day(root.window.through)||root.window.through<root.window.from||
    ![root.manifestDigest,root.contributorDigest,root.transactionsDigest,root.statementFilesDigest].every(digest))return null;
  return {id:root.rootId,from:root.window.from,through:root.window.through};
 };
 const a=read(value.roots[0]),b=read(value.roots[1]);
 return !!a&&!!b&&a.id!==b.id&&(a.through<b.from||b.through<a.from);
}
function protectedCategoryHistoryPinsShape(value:unknown,parent:unknown,requestId:string){
 if(!fields(value,['planDigest','partitionDigest','accountsDigest','members','roots'])||!digest(value.accountsDigest)||
   !protectedComparisonPinsShape({planDigest:value.planDigest,partitionDigest:value.partitionDigest,roots:value.roots})||
   !Array.isArray(value.members)||value.members.length!==2||!Array.isArray(value.roots))return false;
 const member=(p:unknown)=>fields(p,['checkpoint','planDigest','manifestDigest','displayDigest'])&&
  fields(p.checkpoint,['version','head','mac'])&&isRecognitionCheckpoint(p.checkpoint)&&p.checkpoint.head!==requestId&&
  [p.planDigest,p.manifestDigest,p.displayDigest].every(digest)?{checkpoint:p.checkpoint,manifestDigest:p.manifestDigest}:null;
 const [initial,recent]=value.members.map(member);
 return !!initial&&!!recent&&initial.checkpoint.head!==recent.checkpoint.head&&same(parent,recent.checkpoint)&&
  value.roots[0].window.through<value.roots[1].window.from&&
  same([initial.manifestDigest,recent.manifestDigest].sort(),value.roots.map(r=>r.manifestDigest).sort());
}
function protectedExpenseEntityComparisonPinsShape(value:unknown,range:boolean){
 if(!fields(value,['planDigest','partitionDigest','role','window','roots'])||!digest(value.planDigest)||!digest(value.partitionDigest)||
   (value.role!=='account'&&value.role!=='category')||!fields(value.window,['from','through'])||
   expenseEntityWindowKind(value.window.from,value.window.through)!==(range?'bounded_range':'calendar_month')||
   !Array.isArray(value.roots)||value.roots.length!==2)return false;
 const root=(r:unknown,id:string)=>fields(r,['rootId','selectorDigest','manifestDigest','terminalDigest','transactionsDigest','statementFilesDigest'])&&
  r.rootId===id&&[r.selectorDigest,r.manifestDigest,r.terminalDigest,r.transactionsDigest,r.statementFilesDigest].every(digest)?r:null;
 const a=root(value.roots[0],'ledger-expense-entity-first'),b=root(value.roots[1],'ledger-expense-entity-second');
 return !!a&&!!b&&a.selectorDigest!==b.selectorDigest&&
  (value.role==='account'?a.manifestDigest!==b.manifestDigest:a.manifestDigest===b.manifestDigest);
}
const expectedFields=['protectedLedgerView','checkpointHead','checkpointMac','recognitionScopeVersion','erasureRevision',
 'globalRevision','dataRevision','accessRevision','timezone'] as const;
const ordinaryComparisonExpectedFields=expectedFields.slice(1);
const wholeTotal=/^(?:покажи(?:те)?|выведи(?:те)?) +(?:(?:все +)?операции|список +операций), +(?:из +которых +получился +итог|учт[её]нные +в +итоге)[.!?]?$/iu;

export function validProtectedLedgerViewExpected(e:Expected){
 const marked=Object.hasOwn(e,'protectedComparisonProfile');
 const goal=e.protectedLedgerView===recognitionApplicationGoalBudgetView||e.protectedLedgerView===recognitionApplicationGoalBudgetAdoptionView||e.protectedLedgerView===recognitionApplicationGoalBudgetEditView;
 return fields(e,marked?[...expectedFields,'protectedComparisonProfile',...(goal?['goalBudgetParentDigest']:[])]:expectedFields)&&
  (!goal||marked&&digest(e.goalBudgetParentDigest))&&
  (e.protectedLedgerView!==recognitionApplicationRelationSelectionView&&e.protectedLedgerView!==recognitionApplicationCausalUnionView||marked)&&
  (!marked||e.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile&&isApplicationProtectedComparisonView(e.protectedLedgerView))&&
  isRecognitionProtectedLedgerView(e.protectedLedgerView)&&e.recognitionScopeVersion===1&&
  pgRevision(e.dataRevision)&&pgRevision(e.accessRevision)&&pgRevision(e.erasureRevision)&&
  Number.isSafeInteger(e.globalRevision)&&e.globalRevision>=0&&typeof e.timezone==='string'&&
  e.timezone.length>0&&e.timezone.length<=64&&(protectedLedgerViewIsStandalone(e.protectedLedgerView)?
   e.checkpointHead===null&&e.checkpointMac===null:typeof e.checkpointHead==='string'&&digest(e.checkpointMac));
}
function exactOrdinaryFields(e:Expected,keys:readonly string[]){
 return fields(e,keys)&&e.recognitionScopeVersion===1&&pgRevision(e.dataRevision)&&
  pgRevision(e.accessRevision)&&pgRevision(e.erasureRevision)&&Number.isSafeInteger(e.globalRevision)&&e.globalRevision>=0&&
  typeof e.timezone==='string'&&e.timezone.length>0&&e.timezone.length<=64;
}
/** Ordinary receipts keep their own unchanged standalone shape. */
export function validUnifiedRecognitionOrdinaryExpected(e:Expected){
 return exactOrdinaryFields(e,ordinaryComparisonExpectedFields)&&
  (e.checkpointHead===null?e.checkpointMac===null:typeof e.checkpointHead==='string'&&digest(e.checkpointMac));
}
/** The successor is not another protected view and cannot be opened
 * by an older specialized reader. Its exact predecessor is a scope fence
 * only, never a recipe, filter, financial value or reference. */
export function validUnifiedRecognitionProtectedFreshTopicExpected(e:Expected){
 return exactOrdinaryFields(e,[...ordinaryComparisonExpectedFields,'protectedComparisonFreshTopic'])&&
  e.protectedComparisonFreshTopic===recognitionProtectedComparisonFreshTopic&&isRecognitionCheckpoint({
   version:recognitionCheckpointVersion,head:e.checkpointHead,mac:e.checkpointMac});
}
export function potentialProtectedLedgerView(text:string):RecognitionProtectedLedgerView|null{
 if(explicitMerchantDetailLabel(text))return 'selected_merchant_operations';
 if(text.length<=160&&wholeTotal.test(text))return 'merchant_report_total_operations';
 if(potentialRecognitionSubcategoryBreakdown(text))return recognitionProtectedSubcategoryView;
 return possibleRecognitionNamedCategoryShare(text)?'named_expense_category_share':null;
}

/** A staged receipt commits only digests. Both actual selections and their
 * authorized display must be reconstructed inside the current transaction. */
export function inspectProtectedLedgerViewStage(value:unknown,frame:RecognitionSourceFrame){
 const outcomes=plain(value)&&Array.isArray(value.outcomes)?value.outcomes:[];
 const marked=outcomes.some(item=>plain(item)&&plain(item.output)&&typeof item.output.version==='string'&&
  (item.output.version===family||item.output.version.startsWith(family+'/')));
 if(!marked)return {status:'not_protected_view' as const};
 const invalid={status:'invalid' as const},row:unknown=outcomes[0];
 if(!fields(value,['outcomes','execution','planDigest'])||value.execution!==null||value.planDigest!==null||outcomes.length!==1||
  !fields(row,['id','status','output'])||row.id!=='request'||row.status!=='view_ready')return invalid;
 const receipt=row.output;
 const comparison=plain(receipt)&&receipt.view===recognitionProtectedCategoryComparisonView;
 const history=plain(receipt)&&receipt.view===recognitionProtectedCategoryHistoryView;
 const entity=plain(receipt)&&receipt.view===recognitionProtectedExpenseEntityComparisonView;
 if(!fields(receipt,comparison?[...oldReceiptFields,'categoryComparison']:history?[...oldReceiptFields,'categoryHistory']:
    entity?[...oldReceiptFields,'entityComparison']:oldReceiptFields)||
   !isRecognitionProtectedLedgerView(receipt.view)||receipt.version!==viewVersion(receipt.view,entity&&receipt.version===protectedExpenseEntityIntervalVersion)||!same(receipt.frame,frame)||
   comparison&&!protectedComparisonPinsShape(receipt.categoryComparison)||
   history&&!protectedCategoryHistoryPinsShape(receipt.categoryHistory,receipt.parent,frame.requestId)||
   entity&&!protectedExpenseEntityComparisonPinsShape(receipt.entityComparison,receipt.version===protectedExpenseEntityIntervalVersion)||
   ![receipt.proofDigest,receipt.projectionDigest,receipt.transactionsDigest,receipt.statementFilesDigest].every(digest)||
   (protectedLedgerViewIsStandalone(receipt.view)?receipt.parent!==null:
    !fields(receipt.parent,['version','head','mac'])||!isRecognitionCheckpoint(receipt.parent)||receipt.parent.head===frame.requestId))return invalid;
 return {status:'protected_view' as const,receipt:receipt as ProtectedLedgerViewReceipt};
}

type WindowTrust=Parameters<typeof readExactRecognitionCalendarWindow>[3];
type Parent=Parameters<typeof readRecognitionMerchantBucket>[1];
const sharedScope=['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision','globalRevision',
 'globalSnapshotDigest','timezone','anchorAt','periodStart'] as const;
const rubles=(minor:string)=>{
 const n=BigInt(minor),abs=n<0n?-n:n;
 return `${n<0n?'−':''}${(abs/100n).toLocaleString('ru-RU')},${String(abs%100n).padStart(2,'0')} ₽`;
};
const reportRows=(rows:readonly Readonly<{day:string;contributionMinor:string}>[])=>
 rows.map(row=>`${row.day}: ${rubles(row.contributionMinor)}`);

type ApplicationSource=Readonly<{archive:unknown;binding:unknown}>;
export async function recognitionProtectedLedgerDatabaseCurrent(db:PoolClient,ownerId:string,source?:ApplicationSource){
 const name=source&&recognitionApplicationArchiveDatabase(source.binding,source.archive);
 if(source&&!name)return false;
 const allowed=await db.query<{ok:boolean}>(`SELECT ${name?'current_database()=$2':"current_database() ~ '^finance_security_test_[0-9a-f]{16}$'"}
  AND current_user='finance_api' AND session_user='finance_api' AND current_setting('app.user_id',true)=$1
  AND ${recognitionLocalConnectionSql} AS ok`,name?[ownerId,name]:[ownerId]);
 return allowed.rows[0]?.ok===true;
}

export async function prepareProtectedLedgerView(db:PoolClient,view:RecognitionProtectedLedgerView,source:RecognitionExtractionSource,
 basis:JsonObject,trust:WindowTrust,parent:Parent|null,budget:RecognitionWorkBudget,
 exactTotal:ProtectedLedgerTotalOrigin|null,historyGrant?:()=>Promise<RecognitionAuthorizedCategoryHistoryPair|null>,application?:ApplicationSource,goalDraft?:GoalAdviceDraft,review?:PreparedProtectedLedgerView,readbackChild?:Parent):Promise<PreparedProtectedLedgerView|null>{
 const {ownerId,generation,timezone,asOf}=basis;
 if(!trust||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
   basis.protectedLedgerView!==view||basis.certificate!==recognitionDigest(null)||basis.globalScope!=='unfiltered'||
   !recognitionHasUnfilteredLedgerScope(basis)||typeof ownerId!=='string'||typeof generation!=='string'||
   typeof timezone!=='string'||typeof asOf!=='string')return null;
 if(!await recognitionProtectedLedgerDatabaseCurrent(db,ownerId,application))return null;
 const ledger:Pick<NextRecognitionPublicationContext,'basis'|'within'|'readExactLedgerCalendar'>={basis,within:run=>run(db),
  readExactLedgerCalendar:(connection,range,dataset,declared)=>readExactRecognitionCalendarWindow(connection,
   {ownerId,generation,timezone,asOf},range,trust,dataset,declared)};
 const finish=(text:string,projection:Parameters<typeof recognitionDigest>[0],proof:Parameters<typeof recognitionDigest>[0],
  transactions:readonly string[],statementFiles:readonly string[],categoryComparison?:CategoryComparisonPins,categoryHistory?:CategoryHistoryPins,
  entityComparison?:ExpenseEntityComparisonPins,relationSelection?:ApplicationRelationSelection)=>{
  const range=!!entityComparison&&expenseEntityWindowKind(entityComparison.window.from,entityComparison.window.through)==='bounded_range';
  if((!transactions.length&&!protectedViewAllowsNoTransactions(view))||!statementFiles.length||!isIssuedRecognitionExtractionSource(source)||
    (view===recognitionApplicationRelationSelectionView)!==!!relationSelection||
    relationSelection&&(!same(transactions,relationSelection.dependencies)||!same(statementFiles,relationSelection.statementFiles))||
    (view===recognitionProtectedCategoryComparisonView)!==!!categoryComparison||
    (view===recognitionProtectedCategoryHistoryView)!==!!categoryHistory||
    (view===recognitionProtectedExpenseEntityComparisonView)!==!!entityComparison||
    entityComparison&&!protectedExpenseEntityComparisonPinsShape(entityComparison,range)||
    categoryHistory&&!protectedCategoryHistoryPinsShape(categoryHistory,parent?.checkpoint,source.frame.requestId)||
    categoryComparison&&!protectedComparisonPinsShape(categoryComparison))return null;
  const receipt:ProtectedLedgerViewReceipt={version:viewVersion(view,range),view,frame:source.frame,parent:parent?.checkpoint??null,
   proofDigest:recognitionDigest(proof),projectionDigest:recognitionDigest(projection),
   transactionsDigest:recognitionDigest(transactions),statementFilesDigest:recognitionDigest(statementFiles),
   ...(categoryComparison?{categoryComparison}:{}),...(categoryHistory?{categoryHistory}:{}),...(entityComparison?{entityComparison}:{})};
  return freezeRecognitionValue({receipt,text,transactions,statementFiles,...(relationSelection?{relationSelection}:{})});
 };
 if(view===recognitionProtectedExpenseEntityComparisonView){
  if(parent||basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
  const {readExactExpenseEntityComparison}=await import('./analyzer-recognition-exact-expense-entity-comparison.ts');
  const windowBasis={ownerId,generation,timezone,asOf};
  const appAccount=application&&'archiveVersion' in trust&&typeof basis.dataRevision==='string'?
   applicationOwnedAccountWindowReader(db,windowBasis,basis.dataRevision,trust,application.binding):undefined;
  if(application&&!appAccount)return null;
  const exact=await readExactExpenseEntityComparison(db,source,basis,(c,range,data,account)=>account?
   appAccount?appAccount(c,range,account):readSyntheticExactOwnedAccountCalendarWindow(c,windowBasis,range,trust,data,account):
   readExactRecognitionCalendarWindow(c,windowBasis,range,trust,data),budget,!!appAccount);
  return exact?finish(exact.text,exact.projection,exact.pins,exact.transactions,exact.statementFiles,undefined,undefined,exact.pins):null;
 }
 if(view===recognitionProtectedCategoryComparisonView){
  if(parent||basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
  const {readExactExpenseCategoryComparison}=await import('./analyzer-recognition-exact-category-comparison.ts');
  const {expenseCategoryComparisonProjection,renderExpenseCategoryComparison}=await import('./analyzer-recognition-expense-category-comparison-display.ts');
  const exact=await readExactExpenseCategoryComparison({...ledger,readRecognitionExtraction:async()=>({status:'issued',source})},source,budget);
  if(!exact)return null;
  const projection=expenseCategoryComparisonProjection(exact.comparison);
  if(!projection)return null;
  const pins:CategoryComparisonPins={planDigest:exact.planDigest,partitionDigest:exact.partitionDigest,roots:[...exact.roots]};
  return finish(renderExpenseCategoryComparison(projection),projection,pins,exact.transactions,exact.statementFiles,pins);
 }
 if(view===recognitionApplicationGoalBudgetView){
  if(!application||!parent||!goalDraft||!('archiveVersion' in trust)||!same(parent.checkpoint,{version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac})||
   !(await import('./analyzer-recognition-publication-reader.ts')).isAuthenticatedRecognitionPublication(parent)||basis.goalBudgetParentDigest!==recognitionDigest(goalDraft))return null;
  const proof=await import('./analyzer-recognition-goal-budget-candidate-source.ts'),run=await import('./analyzer-recognition-goal-budget-execution.ts');
  const g=proof.proveRecognitionGoalBudgetCandidateSource(source,goalDraft,basis,budget);if(!g)return null;
  const result=await run.executeRecognitionGoalBudgetCandidate(db,basis,g,trust,application.binding,budget);if(!result)return null;
  const prepared=finish(run.renderRecognitionGoalBudgetCandidate(result),{observation:result.observation,proposal:result.proposal},
   {profile:result.profile,subjectDigest:g.subjectDigest,sourceUnion:result.sourceUnion,rootFactDigest:result.rootFactDigest},result.transactions,result.statementFiles);
  if(prepared)verifiedGoalBudgets.set(prepared,result);return prepared;
 }
 if(view===recognitionApplicationGoalBudgetEditView){
  if(!application||!parent||!goalDraft||!review||!('archiveVersion' in trust)||basis.goalBudgetParentDigest!==recognitionDigest(review.receipt))return null;
  const editor=await import('./analyzer-recognition-goal-budget-editor.ts');
  const bound=await editor.bindConfirmedGoalEditSource(db,parent,review,goalDraft,source,basis,budget,readbackChild);
  if(!bound)return null;
  const module=await import('./analyzer-recognition-goal-budget-adoption.ts');
  const revised=await module.renderBoundGoalBudgetEdit(source,basis,bound,budget);
  return revised?finish(revised.text,revised.projection,revised.proof,review.transactions,review.statementFiles):null;
 }
 if(view===recognitionApplicationGoalBudgetAdoptionView){
  const diagnosis=review&&verifiedGoalBudgets.get(review);
  if(!application||!parent||!goalDraft||!review||!diagnosis?.proposal||!('archiveVersion' in trust)||
   !(await import('./analyzer-recognition-publication-reader.ts')).isAuthenticatedRecognitionPublication(parent)||
   review.receipt.version!==protectedApplicationGoalBudgetVersion||review.receipt.frame.requestId!==parent.checkpoint.head||
   !same(parent.checkpoint,{version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac})||
   !review.receipt.parent||review.receipt.parent.head!==goalDraft.frame.requestId||diagnosis.proposal.ownerSubjectDigest!==recognitionDigest(goalDraft))return null;
  const proof=await import('./analyzer-recognition-goal-budget-adoption.ts'),digest=recognitionDigest(review.receipt);
  if(!proof.recognitionGoalBudgetApprovalScope(basis,parent.recordedBasis,digest))return null;
  const adopted=await proof.buildGoalBudgetAssumptionStage(source,basis,goalDraft,diagnosis,digest,budget);
  if(!adopted)return null;
  const result=finish(adopted.text,adopted.projection,adopted.proof,review.transactions,review.statementFiles);
  if(result){
   const value=freezeRecognitionValue({acceptedDigest:recognitionDigest(adopted.proof.adopted),goalSubjectDigest:diagnosis.proposal.ownerSubjectDigest,
    reviewDigest:digest,monthlyExpenseMinor:diagnosis.proposal.minor});
   verifiedAcceptedGoalBudgets.set(result,{value,db,observation:diagnosis,application});
  }
  return result;
 }
 if(goalDraft||review)return null;
 if(view===recognitionApplicationCausalUnionView){
  if(!application||parent||basis.checkpointHead!==null||basis.checkpointMac!==null||!('archiveVersion' in trust))return null;
  const {executeApplicationCausalUnion}=await import('./analyzer-recognition-application-causal-execution.ts');
  const exact=await executeApplicationCausalUnion(db,basis,source,trust,application.binding,budget);
  return exact?finish(exact.text,exact.projection,exact.proof,exact.transactions,exact.statementFiles):null;
 }
 if(view===recognitionApplicationRelationSelectionView){
  if(!application||parent||basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
  const {executeApplicationRelationSelection}=await import('./analyzer-recognition-application-relation-selection.ts');
  const result=await executeApplicationRelationSelection(ledger,source,budget);
  if(!result)return null;
  const d=result.display,selection=result.selection,heading=d.kind==='purchase_refund'?'Покупка и возврат':'Банковские переводы';
  const labels={purchase:'Покупка',refund:'Возврат',transfer_in:'Входящий перевод',transfer_out:'Исходящий перевод'} as Record<string,string>;
  return finish([`${heading}: ${d.from} – ${d.through}. Количество операций: ${d.rows.length}.`,
   ...d.rows.map(r=>`${r.day}, ${labels[r.kind]}: ${rubles(r.amountMinor)}`),
   ...(d.kind==='bank_transfer'?['Единое банковское соответствие подтверждено; имя и личность получателя из него не выводятся.']:[]),
   'Операции сверены с выписками. Ничего не изменено.'].join('\n'),d,result.proof,selection.dependencies,selection.statementFiles,undefined,undefined,undefined,selection);
 }
 if(view===recognitionApplicationScopedListView){
  if(!application||parent||basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
  const {executeApplicationScopedList}=await import('./analyzer-recognition-application-scoped-list.ts');
  const result=await executeApplicationScopedList(ledger,source,budget);
  if(!result)return null;
  const d=result.display,kind=d.scope.kind==='bank'?'банку':d.scope.kind==='category'?'категории':'продавцу';
  return finish([`${d.metric==='expenses'?'Расходы':'Доходы'}: учтённые операции по ${kind} «${d.scope.label}» за ${d.from} – ${d.through}.`,
   `Количество операций: ${d.rows.length}. Итого по сверенным выпискам: ${rubles(d.totalMinor)}.`,...reportRows(d.rows),
   ...(!d.rows.length?['В подтверждённом периоде таких операций нет.']:[])].join('\n'),d,result.proof,result.transactions,result.statementFiles);
 }
 if(view===recognitionApplicationSubcategoryView){
  if(!application||parent||basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
  const {readApplicationSubcategoryBreakdown}=await import('./analyzer-recognition-application-subcategory.ts');
  const native=await readApplicationSubcategoryBreakdown({...ledger,readRecognitionExtraction:async()=>({status:'issued',source})},source,budget);
  if(!native)return null;
  const d=native.observed.display;
  return finish(`Чистые расходы по подкатегориям категории «${d.label}» за ${d.from} – ${d.through}.\n`+
   d.groups!.map(row=>`${row.label}: ${rubles(row.amountMinor)}`).join('\n')+
   `\nИтого по сверенным выпискам: ${rubles(d.totalMinor)}.`,{...d,quality:'reconciled'},native.proof,
   native.observed.dependencies,native.observed.statementFiles);
 }
 if(view===recognitionProtectedSubcategoryView){
  if(parent||basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
  const grant=bindRecognitionProtectedSubcategory(source,basis,budget);
  if(!grant)return null;
  const result=await readRecognitionExpenseCategory({...ledger,readRecognitionExtraction:async()=>({status:'issued',source})},budget,grant);
  if(result.status!=='observed'||!result.exactBreakdown)return null;
  const d=result.display;
  if(!d.groups)return null;
  return finish(`Чистые расходы по подкатегориям категории «${d.label}» за ${d.from} – ${d.through}.\n`+
   d.groups.map(row=>`${row.label}: ${rubles(row.amountMinor)}`).join('\n')+
   `\nИтого по сверенным выпискам: ${rubles(d.totalMinor)}.`,{...d,quality:'reconciled'},
   {scope:{period:grant.period,categoryId:grant.scope.category.id,grouping:'subcategory'},queryDigest:result.queryDigest,
    contributorsDigest:recognitionDigest(result.contributors),...result.exactBreakdown},result.dependencies,result.statementFiles);
 }
 if(view==='named_expense_category_share'||view===recognitionApplicationNamedShareView){
  if(view===recognitionApplicationNamedShareView&&!application)return null;
  if(parent||basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
  const result=await readRecognitionNamedCategoryShare({...ledger,environment:{requestId:source.frame.requestId},
   readRecognitionExtraction:async()=>({status:'issued',source})},budget);
  if(result.status!=='verified_preflight_only')return null;
  const d=result.display,lineage=recognitionNamedShareLineage(result);
  if(!lineage)return null;
  let proof:Parameters<typeof recognitionDigest>[0]=result.evidence;
  if(view===recognitionApplicationNamedShareView){
   const {readApplicationNamedSharePartition}=await import('./analyzer-recognition-application-named-share.ts');
   const native=await readApplicationNamedSharePartition({...ledger,readRecognitionExtraction:async()=>({status:'issued',source})},
    source,result,budget);
   if(!native)return null;
   proof={selection:result.evidence,native};
  }
  const through=new Date(Date.parse(d.period.end)-86_400_000).toISOString().slice(0,10);
  return finish(`Доля категории «${d.category}» в чистых расходах за ${d.period.start} – ${through}: ${d.share}.\n`+
   `Расходы по категории: ${rubles(d.numeratorMinor)}. Все чистые расходы: ${rubles(d.denominatorMinor)}.`,
   d,proof,lineage.transactions,lineage.statementFiles);
 }
 if(!parent||parent.checkpoint.head!==basis.checkpointHead||parent.checkpoint.mac!==basis.checkpointMac||
  parent.recordedBasis.globalScope!=='unfiltered'||!sharedScope.every(k=>parent.recordedBasis[k]===basis[k])||
  Date.parse(parent.recordedAt)>Date.parse(asOf))return null;
 if(view===recognitionProtectedCategoryHistoryView){
  const grant=await historyGrant?.();
  if(!grant)return null;
  const {readExactExpenseCategoryHistory}=await import('./analyzer-recognition-exact-category-comparison.ts');
  const {expenseCategoryHistoryGrowthProjection,renderExpenseCategoryHistoryGrowth}=await import('./analyzer-recognition-expense-category-comparison-display.ts');
  const exact=await readExactExpenseCategoryHistory({...ledger,readRecognitionExtraction:async()=>({status:'issued',source})},
   source,grant,budget);
  if(!exact)return null;
  const projection=expenseCategoryHistoryGrowthProjection(exact.comparison);
  if(!projection)return null;
  return finish(renderExpenseCategoryHistoryGrowth(projection),projection,exact.pins,exact.transactions,exact.statementFiles,undefined,exact.pins);
 }
 if(view==='merchant_report_total_operations'||view==='ledger_total_operations'){
  if(!wholeTotal.test(source.evidence.text)||source.evidence.syntax.length||source.evidence.incomplete.length||
    source.evidence.lexical.some(atom=>atom.kind==='entity'||atom.quoted))return null;
  const grouped=view==='merchant_report_total_operations'?merchantBucketParent(parent,true):null;
  const origin=grouped?{selector:{metric:grouped.proof.display.metric,period:grouped.period},windowDigest:grouped.window.digest,
   sum:grouped.proof.display.totalMinor,count:grouped.proof.analysis.count}:exactTotal;
  if(!origin||!isRecognitionLedgerOutputChoiceSelector(origin.selector))return null;
  const accounts=await recognitionLedgerOutputChoiceAccountsDigest(db,ownerId,basis);
  if(!accounts)return null;
  const {selector}=origin;
  const total=await readRecognitionOperationList(ledger,selector,accounts,
   ()=>isIssuedRecognitionExtractionSource(source),budget);
  if(!total||total.manifestDigest!==origin.windowDigest||
   recognitionDigest(total.statementFiles)!==parent.statementDependencyDigest||total.display.rows.length!==origin.count||
   total.display.rows.reduce((sum,row)=>sum+BigInt(row.contributionMinor),0n).toString()!==origin.sum)return null;
  // The grouping's dependency set can also contain neutral source rows. The
  // complete terminal ledger read supplies the actual contributors; each of
  // its linked transactions must still belong to the authenticated parent.
  const {rows}=await db.query<{transaction_id:string}>(`SELECT transaction_id FROM finance.analyzer_dependency
   WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id LIMIT 1001 FOR SHARE`,[ownerId,parent.checkpoint.head]);
  const parentIds=rows.map(row=>row.transaction_id),parentPopulation=new Set(parentIds);
  budget.tick(parentIds.length+total.transactions.length);
  if(parentIds.length>1000||recognitionDigest(parentIds)!==parent.transactionDependencyDigest||
   total.transactions.some(id=>!parentPopulation.has(id)))return null;
  const d=total.display;
  return finish([`Операции, учтённые в итоге за ${d.from} – ${d.through}.`,
   `Итого: ${rubles(origin.sum)}.`,...reportRows(d.rows),...(!d.rows.length?['В подтверждённом периоде таких операций нет.']:[])].join('\n'),d,
   {parentPlan:parent.stored.staged.planDigest,window:total.manifestDigest,query:total.queryDigest,
    population:total.populationDigest,parentDependencies:parent.transactionDependencyDigest,accounts},total.transactions,total.statementFiles);
 }
 const label=explicitMerchantDetailLabel(source.evidence.text);
 if(!label)return null;
 const result=await readRecognitionMerchantBucket(db,parent,label,budget);
 if(!result)return null;
 const d=result.display;
 return finish([`Операции продавца «${d.label}» за ${d.from} – ${d.through}.`,
  d.metric==='expenses'?`Чистые расходы: ${rubles(d.totalMinor)}.`:`Поступления: ${rubles(d.totalMinor)}.`,
  ...reportRows(d.rows)].join('\n'),d,
  {origin:result.originDigest,selection:result.readDigest},result.transactions,result.statementFiles);
}
