import {bindApplicationCausalUnion,type ApplicationCausalSource} from './analyzer-recognition-application-causal-source.ts';
import {bindApplicationRelationSelection,potentialApplicationRelationSelection,type RelationSelectionGrant} from './analyzer-recognition-relation-selection-source.ts';
import {bindApplicationScopedList,potentialApplicationScopedList,type ApplicationScopedListGrant} from './analyzer-recognition-scoped-list-source.ts';
import {bindRecognitionNamedCategoryShare,possibleRecognitionNamedCategoryShare,type NamedCategoryShareScope} from './analyzer-recognition-named-category-share-source.ts';
import {bindApplicationSubcategory} from './analyzer-recognition-expense-category-publication.ts';
import {recognitionApplicationCausalUnionView,recognitionApplicationRelationSelectionView,recognitionApplicationScopedListView,recognitionApplicationSubcategoryView,recognitionApplicationNamedShareView} from './analyzer-recognition-read-contract.ts';
import {expenseEntityCalendarMonth} from './analyzer-recognition-exact-civil-window.ts';
import {bindRecognitionLedgerComparison} from './analyzer-recognition-ledger-comparison.ts';
import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import {proveRecognitionExactCategoryComparisonHistorySource,type RecognitionExactCategoryComparisonHistorySource}
 from './analyzer-recognition-exact-category-comparison-history-source.ts';
import {proveRecognitionExactCategoryComparisonSource,type RecognitionExactCategoryComparisonSource}
 from './analyzer-recognition-exact-category-comparison-source.ts';
import {proveRecognitionExactExpenseEntityComparisonSource,type RecognitionExactExpenseEntityComparisonSource}
 from './analyzer-recognition-exact-expense-entity-comparison-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {bindRecognitionLedgerQuery,verifyRecognitionLedgerCandidate} from './analyzer-recognition-ledger-binding.ts';
import {pgRevision,readRecognitionLedgerRows,recognitionHasUnfilteredLedgerScope,recognitionProtectedCategoryComparisonView,
 recognitionProtectedCategoryHistoryView,recognitionProtectedExpenseEntityComparisonView} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';

type Native=Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
type Selected=Readonly<
 {view:typeof recognitionApplicationCausalUnionView;proof:Readonly<{frame:RecognitionExtractionSource['frame'];mode:ApplicationCausalSource['mode'];planInputDigest:string}>}|
 {view:typeof recognitionApplicationRelationSelectionView;proof:RelationSelectionGrant}|
 {view:typeof recognitionApplicationScopedListView;proof:ApplicationScopedListGrant}|
 {view:typeof recognitionApplicationSubcategoryView;proof:Readonly<{frame:RecognitionExtractionSource['frame'];partitionDigest:string}>}|
 {view:typeof recognitionApplicationNamedShareView;proof:NamedCategoryShareScope}|
 {view:typeof recognitionProtectedCategoryComparisonView;proof:RecognitionExactCategoryComparisonSource}|
 {view:typeof recognitionProtectedCategoryHistoryView;proof:RecognitionExactCategoryComparisonHistorySource}|
 {view:typeof recognitionProtectedExpenseEntityComparisonView;proof:RecognitionExactExpenseEntityComparisonSource}
>;
type Failure='unissued_or_stale_source'|'unapproved_or_mismatched_stamp'|'ambiguous_route'|
 'unproved_comparison'|'out_of_closed_allowlist'|'work_limit';
export type RecognitionPrivateComparisonRoute=Readonly<
 {status:'deny';reason:Failure}|
 {status:'ordinary';proof:Native}|
 ({status:'protected';phase:'candidate_unstamped'|'source_matches_mode_stamp'}&Selected)
>;
const denied=(reason:Failure)=>freezeRecognitionValue({status:'deny' as const,reason});
const views=new Set<unknown>([recognitionProtectedCategoryComparisonView,recognitionProtectedCategoryHistoryView,
 recognitionProtectedExpenseEntityComparisonView]);
const noCertificate=recognitionDigest(null);
const incompatibleModeFields=['plannedObligationView','cashInspectionView','sectionChainRestore','sectionChainEdit','depositEdit',
 'loanScheduleView','depositExplanationView','savingsTargetEdit','recurringHistoryAdapter','expenseCategoryAdapter',
 'purchaseAmountAdapter','expenseLoanFixture','ownedChoiceVersion','loanTermsVersion','clarificationProtocol','clarificationTargetDigest'] as const;

function closedBasis(source:RecognitionExtractionSource,basis:JsonObject){
 return isIssuedRecognitionCatalogSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&
  basis.certificate===noCertificate&&basis.registryHash===recognitionWire.registryHash&&basis.registryVersion===recognitionWire.registry.version&&
  basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
  [basis.ownerId,basis.chatId,basis.chatEpoch,basis.generation].every(x=>typeof x==='string'&&x.length>0)&&
  [basis.accessRevision,basis.dataRevision,basis.erasureRevision].every(pgRevision);
}
function ordinaryStandalone(proof:Native,budget:RecognitionWorkBudget):boolean{
 if(proof.mode!=='standalone'&&proof.mode!=='category_groups'||!verifyRecognitionLedgerCandidate(proof,proof.expectedTask,budget))return false;
 const {node}=proof,metric=node.parameters?.['analysis.metric'],rows=readRecognitionLedgerRows(node.conditions?.rows);
 return (metric==='income'||metric==='expenses')&&!!rows&&!rows.bank&&
   same(node.parameters,{'analysis.metric':metric,...(proof.mode==='category_groups'?{'analysis.grouping':'category'}:{})});
}

/** Initial private allowlist only. Caller must separately acquire the correct
 * server-owned opt-in, authorization/session/atomic claim, current catalog
 * and final attestation. Do not mount this as ordinary routing and do not
 * call it for replay or disclosure: C10 authenticated metadata decides that.
 *
 * A text/token hint does not select a route and never permits a fallback.
 * Unstamped protected output is only a candidate, not an execution witness.
 * Following stamping, issue a separate source tied to the final basis and
 * confirm this exact mode; an old proof cannot cross those basis identities. */
export function selectRecognitionPrivateComparisonRoute(source:RecognitionExtractionSource,basis:JsonObject,
 budget:RecognitionWorkBudget):RecognitionPrivateComparisonRoute{
 return selectScopedComparisonRoute(source,basis,budget,false);
}
function selectScopedComparisonRoute(source:RecognitionExtractionSource,basis:JsonObject,
 budget:RecognitionWorkBudget,ordinaryArchive:boolean):RecognitionPrivateComparisonRoute{
 if(!closedBasis(source,basis))return denied('unissued_or_stale_source');
 const stamped=Object.hasOwn(basis,'protectedLedgerView'),mode=basis.protectedLedgerView;
 if(stamped&&!views.has(mode)&&!(ordinaryArchive&&(mode===recognitionApplicationNamedShareView||mode===recognitionApplicationSubcategoryView||mode===recognitionApplicationScopedListView||mode===recognitionApplicationRelationSelectionView||mode===recognitionApplicationCausalUnionView))||incompatibleModeFields.some(k=>Object.hasOwn(basis,k)))return denied('unapproved_or_mismatched_stamp');
 let limited=false;
 const shared:RecognitionWorkBudget={tick(amount){
  if(limited)throw new RecognitionWorkLimit();
  try{budget.tick(amount);}
  catch(error){if(error instanceof RecognitionWorkLimit)limited=true;throw error;}
 }};
 try{
  shared.tick();
  const candidates:Selected[]=[];
  const causal=ordinaryArchive&&bindApplicationCausalUnion(source,basis,shared);
  if(causal)candidates.push({view:recognitionApplicationCausalUnionView,proof:{frame:source.frame,mode:causal.mode,planInputDigest:recognitionDigest({frame:source.frame,nodes:causal.nodes,bindings:causal.bindings})}});
  const relation=ordinaryArchive&&potentialApplicationRelationSelection(source.evidence.text)&&bindApplicationRelationSelection(source,basis,shared);
  if(relation)candidates.push({view:recognitionApplicationRelationSelectionView,proof:relation});
  const scoped=ordinaryArchive&&potentialApplicationScopedList(source.evidence.text)&&bindApplicationScopedList(source,basis,shared);
  if(scoped)candidates.push({view:recognitionApplicationScopedListView,proof:scoped});
  const breakdown=ordinaryArchive&&source.evidence.lexical.some(x=>x.kind==='enum'&&x.key==='analysis.grouping.subcategory')&&bindApplicationSubcategory(source,basis,shared);
  if(breakdown)candidates.push({view:recognitionApplicationSubcategoryView,proof:{frame:source.frame,partitionDigest:recognitionDigest({frame:source.frame,category:breakdown.scope.category,period:breakdown.period,node:breakdown.node})}});
  const share=ordinaryArchive&&possibleRecognitionNamedCategoryShare(source.evidence.text)&&bindRecognitionNamedCategoryShare(source,basis,shared);
  if(share)candidates.push({view:recognitionApplicationNamedShareView,proof:share});
  const explicit=proveRecognitionExactCategoryComparisonSource(source,basis,shared);
  if(explicit?.metric==='expenses')candidates.push({view:recognitionProtectedCategoryComparisonView,proof:explicit});
  const history=proveRecognitionExactCategoryComparisonHistorySource(source,basis,shared);
  if(history)candidates.push({view:recognitionProtectedCategoryHistoryView,proof:history});
  const named=proveRecognitionExactExpenseEntityComparisonSource(source,basis,shared);
  if(named&&(ordinaryArchive||expenseEntityCalendarMonth(named.selector.period)))candidates.push({view:recognitionProtectedExpenseEntityComparisonView,proof:named});
  const native=bindRecognitionLedgerQuery(source,basis,shared);
  const local=native.status==='proven'&&ordinaryStandalone(native,shared)?native:null;
  if(limited)return denied('work_limit');
  if(candidates.length+Number(!!local)>1)return denied('ambiguous_route');
  const selected=candidates[0];
  if(stamped&&selected?.view!==mode)return denied('unapproved_or_mismatched_stamp');
  if(selected){
   const phase=stamped?'source_matches_mode_stamp' as const:'candidate_unstamped' as const;
   return freezeRecognitionValue({status:'protected',phase,...selected});
  }
  if(local)return freezeRecognitionValue({status:'ordinary',proof:local});
  // Diagnostic distinction only; absence of a known comparison token does
  // not grant ordinary handling or external interpretation of unknown text.
  if(source.evidence.lexical.some(t=>!t.quoted&&t.kind==='operation'&&t.key==='compare'))return denied('unproved_comparison');
  return denied('out_of_closed_allowlist');
 }catch(error){if(error instanceof RecognitionWorkLimit)return denied('work_limit');throw error;}
}

/** The application also owns an independent, complete two-total C04 grammar.
 * A comparison verb is not evidence that the protected family owns a turn.
 * This is only disjoint fresh native admission, not a financial read, model
 * offer, recovery, or a fallback after a failed protected proof/withdrawal. */
export function selectRecognitionApplicationComparisonRoute(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const local=selectScopedComparisonRoute(source,basis,budget,true);
 if(basis.checkpointHead!==null||basis.checkpointMac!==null||Object.hasOwn(basis,'protectedLedgerView')||
    local.status!=='protected'&&(local.status!=='deny'||local.reason!=='unproved_comparison'))return local;
 const native=bindRecognitionLedgerComparison(source,basis,budget);
 if(native.status!=='proven')return native.reason==='work_limit'?denied('work_limit'):local;
 if(local.status==='protected')return denied('ambiguous_route');
 return Object.freeze({status:'native_period_totals' as const,proof:native});
}
