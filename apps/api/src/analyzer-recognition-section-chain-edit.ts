import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {compileRecognitionPlan} from './analyzer-recognition-plan.ts';
import type {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,pgRevision,recognitionCheckpointVersion,recognitionHasUnfilteredLedgerScope,recognitionSectionChainEditVersion,recognitionSectionChainRestoreVersion} from './analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import type {RecognitionSectionReportLabel} from './analyzer-recognition-section-report-label.ts';
import {extendRecognitionSectionChainEdit,proveRecognitionSectionChain,restoreRecognitionSectionChain} from './analyzer-recognition-section-chain.ts';
import {recognitionSectionChainPorts} from './analyzer-recognition-section-chain-ports.ts';
import {recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

type Prior=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;
const sameScope=['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision','globalRevision',
 'globalScope','globalSnapshotDigest','timezone','certificate','anchorAt','periodStart','registryVersion','registryHash','semanticHash',
 'planHash','promptHash','policyVersion'] as const;
const basisKeys=[...sameScope,'checkpointHead','checkpointMac','asOf'];
const keys=(v:unknown,fields:readonly string[])=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&
 Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
const hash=(v:unknown)=>typeof v==='string'&&v.length===64&&/^[a-f0-9]+$/u.test(v);
const stamp=(x:unknown):x is string=>typeof x==='string'&&x.length===24&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;

/** Only the existing authenticated C10 reader may supply parent/active and
 * the scoped original. The public edit cannot name an origin message or
 * consume previously calculated rows. Confirm the whole input/link DAG. */
export async function prepareRecognitionSectionChainEdit(prior:Prior,active:RecognitionCheckpoint,original:RecognitionExtractionSource,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,
 restore?:Readonly<{active:RecognitionCheckpoint;activeBasis:JsonObject;label:RecognitionSectionReportLabel}>){
 const marked=restore?'sectionChainRestore':'sectionChainEdit';
 const expectedVersion=restore?recognitionSectionChainRestoreVersion:recognitionSectionChainEditVersion;
 const current=restore?.active??active;
 const recorded=prior.recordedBasis,e=prior.expected,{stored}=prior,{reply,staged}=stored;
 if(!isRecognitionCheckpoint(active)||!same(prior.checkpoint,active)||!isIssuedRecognitionExtractionSource(original)||
  original.frame.requestId!==active.head||original.frame.sourceDigest!==prior.recordedSourceDigest||
  original.frame.basisDigest!==prior.recordedBasisDigest||!isIssuedRecognitionExtractionSource(source)||
  basis[marked]!==expectedVersion||basis.checkpointHead!==current.head||basis.checkpointMac!==current.mac||
  restore&&(!keys(restore.activeBasis,[...basisKeys,'sectionChainEdit'])||
   restore.activeBasis.sectionChainEdit!==recognitionSectionChainEditVersion||
   !sameScope.every(k=>restore.activeBasis[k]===basis[k])||
   restore.activeBasis.checkpointHead!==active.head||restore.activeBasis.checkpointMac!==active.mac||
   !stamp(restore.activeBasis.asOf)||!stamp(basis.asOf)||!stamp(recorded.asOf)||
   recorded.asOf>restore.activeBasis.asOf||restore.activeBasis.asOf>basis.asOf)||
  !keys(basis,[...basisKeys,marked])||!keys(recorded,basisKeys)||!sameScope.every(k=>recorded[k]===basis[k])||
  recorded.checkpointHead!==null||recorded.checkpointMac!==null||e.checkpointHead!==null||e.checkpointMac!==null||
  e.recognitionScopeVersion!==1||!recognitionHasUnfilteredLedgerScope(basis)||!pgRevision(e.erasureRevision)||
  e.erasureRevision!==recorded.erasureRevision||e.dataRevision!==recorded.dataRevision||e.accessRevision!==recorded.accessRevision||
  !stamp(recorded.asOf)||!stamp(basis.asOf)||recorded.asOf!==prior.recordedAt||recorded.asOf>basis.asOf||
  prior.hasDependencies||prior.callState!==undefined||!prior.currentLedgerWindowPolicy||!prior.currentPeriodComparisonPolicy||
  !keys(stored,['reply','staged'])||!keys(staged,['outcomes','planDigest','execution'])||!staged.planDigest||!staged.execution||
  !same(reply.result,{version:recognitionCheckpointVersion,status:'ok',planDigest:staged.planDigest,replayed:false,
   asOfRevision:recorded.dataRevision,historical:false,understandingCalls:0})||reply.id!==active.head||
  reply.answer.mode!=='deterministic'||reply.answer.generation!==recorded.generation||reply.answer.revision!==recorded.dataRevision||
  reply.answer.computedAt!==recorded.asOf||reply.answer.report?.version!=='cashneuro-report/1'||reply.answer.proposal!==undefined)return null;
 try{
  const fresh=proveRecognitionSectionChain(original,recorded,budget);
  if(!fresh||!same(staged.outcomes,fresh.nodes.map(n=>({id:n.id,status:'semantic_ready',nodes:[n]})))||
     reply.answer.report.sections.length!==fresh.nodes.length)return null;
  const built=await compileRecognitionPlan({...original.frame,basis:recorded,nodes:fresh.nodes,bindings:fresh.links.map(x=>x.binding)},
   {...recognitionSectionChainPorts(fresh),current:async()=>true},budget);
  const old=built.envelope,run=staged.execution;
  if(!old||old.planDigest!==staged.planDigest||run.status!=='ok'||!same(run.metrics,{invocations:fresh.nodes.length,materializations:fresh.links.length})||
   !same(run.nodeStates,fresh.nodes.map(n=>[n.id,'ok']))||run.outputs.length!==fresh.nodes.length)return null;
  for(const [i,n] of fresh.nodes.entries()){
   budget.tick();
   const r=run.outputs[i],v=r?.outputs[0]?.fact;
   if(!r||r.id!==n.id||r.status!=='ok'||r.outputs.length!==1||r.outputs[0]!.key!==recognitionResultKey||
    !v||v.quality!=='exact'||v.type!=='display_result'||v.role!=='display'||v.referenceEligible||
    v.basisDigest!==prior.recordedBasisDigest||v.provenance.basisDigest!==prior.recordedBasisDigest||
    v.provenance.stepId!==n.id||v.provenance.planDigest!==old.planDigest||v.provenance.owner!==n.operation||
    v.provenance.registryHash!==recognitionWire.registryHash||v.provenance.locator!=='native_result'||v.provenance.variant!==n.variant||
    !hash(v.provenance.inputDigest)||!Array.isArray(v.provenance.sourceReceipts)||
    v.provenance.sourceReceipts.length!==(i===0?0:1)||!v.provenance.sourceReceipts.every(hash)||
    !same(v.value,reply.answer.report.sections[i]?.calculation))return null;
  }
  if(restore){
   const {label}=restore;
   return label.originPlanDigest===old.planDigest&&same(label.origin,active)?
    restoreRecognitionSectionChain(source,basis,fresh,current,label,budget):null;
  }
  return extendRecognitionSectionChainEdit(source,basis,fresh,active,old.planDigest,budget);
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return null;throw e;}
}
