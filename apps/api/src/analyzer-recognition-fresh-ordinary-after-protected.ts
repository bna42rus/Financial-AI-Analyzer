import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {verifyRecognitionLedgerCandidate} from './analyzer-recognition-ledger-binding.ts';
import type {RecognitionPrivateComparisonRoute} from './analyzer-recognition-private-comparison-route.ts';
import {isRecognitionCheckpoint,pgRevision,readRecognitionLedgerRows,recognitionCheckpointVersion,
 recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';

type Ordinary=Extract<RecognitionPrivateComparisonRoute,{status:'ordinary'}>;
type Span=Readonly<{start:number;end:number}>;
const inside=(a:Span,b:Span)=>a.start<=b.start&&a.end>=b.end;
const noCertificate=recognitionDigest(null);

/** Additional C04 case for the unified private API. Reuse an existing proved
 * ordinary route; nothing can be inherited from the preceding protected
 * answer. The caller must separately authenticate that exact current
 * protected checkpoint and its receipt/dependencies under the active
 * session, before admitting the transition. A structurally pinned basis
 * here alone proves no receipt, checkpoint MAC, lease or historical access.
 *
 * A new ordinary read is not a replay of the protected result. The ordinary
 * path must get a fresh C09 result and C10 receipt on its own authorized
 * sources, never copy a prior report, totals, scope or comparison filter. */
export function readRecognitionFreshOrdinaryAfterProtected(source:RecognitionExtractionSource,basis:JsonObject,
 selected:RecognitionPrivateComparisonRoute,budget:RecognitionWorkBudget):Ordinary|null{
 if(selected.status!=='ordinary'||!isIssuedRecognitionCatalogSource(source)||selected.proof.frame!==source.frame||
    source.frame.basisDigest!==recognitionDigest(basis)||basis.certificate!==noCertificate||
    basis.registryHash!==recognitionWire.registryHash||basis.registryVersion!==recognitionWire.registry.version||
    basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
    ![basis.ownerId,basis.chatId,basis.chatEpoch,basis.generation].every(x=>typeof x==='string'&&x.length>0)||
    ![basis.accessRevision,basis.dataRevision,basis.erasureRevision].every(pgRevision)||
    Object.hasOwn(basis,'protectedLedgerView')||basis.checkpointHead===source.frame.requestId||
    !isRecognitionCheckpoint({version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac}))return null;
 try{
  const {proof}=selected,{node}=proof,{lexical,numbers,syntax,incomplete}=source.evidence;
  const grouped=proof.mode==='category_groups';
  if(!grouped&&proof.mode!=='standalone'||node.action!=='compute'||node.subject!=='report'||node.operation!=='sum'||
    !node.visible||node.proof!=='true'||node.variant||node.internal||node.blocked||Object.hasOwn(proof.expectedTask,'context')||
    syntax.length||incomplete.length||!verifyRecognitionLedgerCandidate(proof,proof.expectedTask,budget))return null;
  const metric=node.parameters?.['analysis.metric'],rows=readRecognitionLedgerRows(node.conditions?.rows);
  if(!rows||rows.bank||Object.keys(node.conditions??{}).length!==1||!['income','expenses'].includes(String(metric))||
    !same(node.requestedOutputs,[grouped?recognitionResultKey:'report.total'])||
    !same(node.parameters,{'analysis.metric':metric,...(grouped?{'analysis.grouping':'category'}:{})}))return null;
  budget.tick(lexical.length+numbers.length+proof.obligations.length);
  const periods=proof.obligations.filter(o=>o.atom.kind==='condition'&&o.atom.role==='operation_date_interval');
  const intent=proof.obligations.filter(o=>o.atom.kind==='intent'&&o.atom.role==='aggregate_intent');
  const measured=proof.obligations.filter(o=>o.atom.kind==='parameter'&&o.atom.role==='ledger_metric');
  if(periods.length!==1||intent.length!==1||measured.length!==1||
    lexical.some(t=>t.quoted||t.kind==='entity'||t.entityRef!==undefined))return null;
  const window=periods[0]!,core=intent[0]!,metricSpan=measured[0]!;
  // Match a year-bearing civil literal within the exact native period span,
  // not numbers in the command/labels. This narrow transition does not use
  // a carried/signing-date year or add a new calendar interpretation policy.
  if(!numbers.some(n=>!n.quoted&&inside(window,n)&&
    (/^[0-9]{4}$/u.test(n.raw)||n.alternatives.some(a=>a.kind==='date'&&typeof a.value==='string'))))return null;
  if(grouped){
   const grouping=proof.obligations.filter(o=>o.atom.kind==='parameter'&&o.atom.role==='partition_by_category');
   if(grouping.length!==1)return null;
  }else if(!lexical.some(t=>inside(core,t)&&(
   t.kind==='operation'&&t.key==='sum'||
   t.kind==='marker'&&t.key==='request_quantity'&&t.start<=metricSpan.start||
   t.kind==='action'&&t.key==='compute'&&t.end<=metricSpan.start&&
    !lexical.some(x=>x.kind==='action'&&x.key==='read'&&x.start===t.start&&x.end===t.end)
  )))return null; // A bare metric noun does not choose sum vs. rows.
  return selected;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
