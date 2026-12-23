import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {bindRecognitionExpenseLoanSource,isRecognitionExpenseLoanSourceProof,recognitionExpenseLoanSourcePlanProof} from './analyzer-recognition-expense-loan-source.ts';
import {bindRecognitionLedgerQuery,verifyRecognitionLedgerCandidate} from './analyzer-recognition-ledger-binding.ts';
import {recognitionExecutionKey} from './analyzer-recognition-catalogue.ts';
import {recognitionApplicationCausalUnionView,recognitionUnifiedProtectedComparisonProfile,pgRevision,recognitionHasUnfilteredLedgerScope,readRecognitionLedgerRows,isRecognitionLedgerSumMetric} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';
import type {compileRecognitionPlan,RecognitionBinding,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
const h='[ \\t\\u00a0\\u202f]';
// A source-quality qualifier, not a financial scope or wording-specific
// amount. All remaining semantics must come from the original C04 span.
const qualify=new RegExp(`^${h}*по${h}+(?:сверенным|подтвержд[её]нным)${h}+выпискам${h}*:${h}*`,'iu');
const ledgerKey=recognitionExecutionKey({action:'compute',subject:'report',operation:'sum'});
type Native=Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
type Hidden=NonNullable<ReturnType<typeof bindRecognitionExpenseLoanSource>>;
type PlanProof=Parameters<typeof compileRecognitionPlan>[1];
export type ApplicationCausalSource=Readonly<{source:RecognitionExtractionSource;mode:'total'|'loan'|'percentage';nodes:readonly VerifiedRecognitionNode[];bindings:readonly RecognitionBinding[];
 planProof:Pick<PlanProof,'verifyNode'|'verifyBinding'>;bound?:Hidden}>;
const issued=new WeakSet<ApplicationCausalSource>();
/** Only this explicit source-quality qualifier reserves the standalone
 * subtype on an unproved source. Other registered compound owners retain
 * their original route; an actual hidden ledger DAG is selected by tokens
 * and the existing full source binder, never a generic `then/result` hint. */
export function potentialApplicationCausalUnion(text:string){return text.length<=1500&&qualify.test(text);}
function current(source:RecognitionExtractionSource,basis:JsonObject){
 return isIssuedRecognitionCatalogSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&basis.certificate===recognitionDigest(null)&&
  basis.registryVersion===recognitionWire.registry.version&&basis.registryHash===recognitionWire.registryHash&&basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
  basis.checkpointHead===null&&basis.checkpointMac===null&&[basis.ownerId,basis.generation,basis.chatId,basis.chatEpoch].every(x=>typeof x==='string'&&x.length>0)&&
  [basis.accessRevision,basis.dataRevision,basis.erasureRevision].every(pgRevision)&&
  (!Object.hasOwn(basis,'protectedLedgerView')&&!Object.hasOwn(basis,'protectedComparisonProfile')||
   basis.protectedLedgerView===recognitionApplicationCausalUnionView&&basis.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile);
}
function nativeTotal(p:Native,budget:RecognitionWorkBudget){
 const {node}=p,params=node.parameters;
 return p.mode==='standalone'&&node.visible&&node.proof==='true'&&recognitionExecutionKey(node)===ledgerKey&&!!readRecognitionLedgerRows(node.conditions?.rows)&&
  same(node.requestedOutputs,['report.total'])&&!!params&&Object.keys(params).length===1&&isRecognitionLedgerSumMetric(params['analysis.metric'])&&verifyRecognitionLedgerCandidate(p,p.expectedTask,budget);
}
/** Whole qualified singleton request, or the pre-existing source-proved
 * compound expense-to-calculator DAG. No detached substring extraction,
 * no old continuation or previous result, no alternate route on failure. */
export function bindApplicationCausalUnion(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):ApplicationCausalSource|null{
 if(source.evidence.text.length>1500||!current(source,basis))return null;
 try {
  const {text,lexical,syntax,incomplete,numbers,wordNumbers}=source.evidence;
  if(incomplete.length||syntax.length||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
  budget.tick(text.length+lexical.length+numbers.length+wordNumbers.length);
  const prefix=qualify.exec(text);
  const sequence=lexical.find(x=>x.kind==='marker'&&x.key==='sequence'&&!x.quoted);
  const hidden=sequence&&lexical.some(x=>x.kind==='metric'&&x.key==='expenses'&&x.end<=sequence.start&&!x.quoted)&&
   lexical.some(x=>x.kind==='marker'&&x.key==='without_output'&&!x.quoted)&&lexical.some(x=>x.kind==='output'&&x.key==='report.total'&&x.start>sequence.end&&!x.quoted);
  if(!prefix&&!hidden)return null;
  if(prefix){
   const start=prefix[0].length;
   if(start>=text.length||lexical.some(x=>x.quoted||x.kind==='entity'||x.start<start&&x.end>start)||
    [...numbers,...wordNumbers].some(n=>n.start<start))return null;
   const p=bindRecognitionLedgerQuery(source,basis,budget,{id:'verified-ledger-total',start,end:text.length},'explicit_or_bound_relative');
   if(p.status!=='proven'||!nativeTotal(p,budget)||p.obligations.some(o=>o.start<start||o.end>text.length))return null;
   const grant:ApplicationCausalSource=Object.freeze({source,mode:'total',nodes:[p.node],bindings:[],planProof:Object.freeze({
    verifyBinding:async()=>false,
    async verifyNode(node:VerifiedRecognitionNode,d:Parameters<PlanProof['verifyNode']>[1],frame:Parameters<PlanProof['verifyNode']>[2],work:RecognitionWorkBudget){return current(source,basis)&&same(node,p.node)&&d.owner==='ledger'&&d.key===ledgerKey&&frame.requestId===source.frame.requestId&&frame.basisDigest===source.frame.basisDigest&&frame.sourceDigest===source.frame.sourceDigest&&nativeTotal(p,work);}
   })});issued.add(grant);return grant;
  }
  const found=(['loan','percentage'] as const).flatMap(mode=>{const proof=bindRecognitionExpenseLoanSource(source,basis,budget,mode);return proof?[{mode,proof}]:[];});
  if(found.length!==1)return null;
  const {mode,proof}=found[0]!,planProof=recognitionExpenseLoanSourcePlanProof(proof);if(!planProof||!isRecognitionExpenseLoanSourceProof(proof,source))return null;
  const grant:ApplicationCausalSource=Object.freeze({source,mode,nodes:proof.nodes,bindings:[proof.binding],planProof,bound:proof});issued.add(grant);return grant;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function applicationCausalUnionCurrent(g:ApplicationCausalSource,basis:JsonObject){
 return issued.has(g)&&current(g.source,basis)&&basis.protectedLedgerView===recognitionApplicationCausalUnionView&&basis.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile&&
  (g.mode==='total'||!!g.bound&&isRecognitionExpenseLoanSourceProof(g.bound,g.source));
}
