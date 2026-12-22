import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {executeRecognitionPlan} from './analyzer-recognition-execute.ts';
import {compileRecognitionPlan} from './analyzer-recognition-plan.ts';
import type {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,pgRevision,recognitionCheckpointVersion,recognitionHasUnfilteredLedgerScope,recognitionSectionChainEditVersion,recognitionSectionChainRestoreVersion} from './analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {extendRecognitionSectionChainEdit,proveRecognitionSectionChain,recognitionSectionChainEditLimit,restoreRecognitionSectionChain} from './analyzer-recognition-section-chain.ts';
import type {RecognitionSectionChain} from './analyzer-recognition-section-chain.ts';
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

type SourceRecord=Readonly<{prior:Prior;source:RecognitionExtractionSource}>;

type Graph=Readonly<{chain:RecognitionSectionChain;checkpoint:RecognitionCheckpoint;planDigest:string;asOf:string;label:Prior['sectionReportLabel']}>;

async function checkSavedSectionGraph(record:SourceRecord,basis:JsonObject,budget:RecognitionWorkBudget,parent?:Graph,root?:Graph):Promise<Graph|null>{
 const {prior,source}=record,{checkpoint,recordedBasis:recorded,expected:e,stored}=prior,{reply,staged}=stored;
 const restored=!!parent&&e.sectionChainRestore===recognitionSectionChainRestoreVersion;
 const marker=parent?[restored?'sectionChainRestore':'sectionChainEdit']:[];
 const label=prior.sectionReportLabel;
 if(!isRecognitionCheckpoint(checkpoint)||!isIssuedRecognitionExtractionSource(source)||
  source.frame.requestId!==checkpoint.head||source.frame.sourceDigest!==prior.recordedSourceDigest||
  source.frame.basisDigest!==prior.recordedBasisDigest||!keys(recorded,[...basisKeys,...marker])||
  !sameScope.every(k=>recorded[k]===basis[k])||recorded.checkpointHead!==(parent?.checkpoint.head??null)||
  recorded.checkpointMac!==(parent?.checkpoint.mac??null)||e.checkpointHead!==recorded.checkpointHead||e.checkpointMac!==recorded.checkpointMac||
  parent&&(restored?(!root||!parent.label||label||recorded.sectionChainRestore!==recognitionSectionChainRestoreVersion):
   (!label||recorded.sectionChainEdit!==recognitionSectionChainEditVersion||!same(label.origin,parent.checkpoint)||label.originPlanDigest!==parent.planDigest))||
  e.recognitionScopeVersion!==1||!pgRevision(e.erasureRevision)||e.erasureRevision!==recorded.erasureRevision||
  e.dataRevision!==recorded.dataRevision||e.accessRevision!==recorded.accessRevision||
  !stamp(recorded.asOf)||!stamp(basis.asOf)||recorded.asOf!==prior.recordedAt||recorded.asOf>basis.asOf||
  parent&&parent.asOf>recorded.asOf||
  prior.hasDependencies||prior.callState!==undefined||!prior.currentLedgerWindowPolicy||!prior.currentPeriodComparisonPolicy||
  !keys(stored,['reply','staged',...(parent&&!restored?['sectionReportLabel']:[])])||!keys(staged,['outcomes','planDigest','execution'])||
  !staged.planDigest||!staged.execution||!['ok','partial'].includes(staged.execution.status)||!same(reply.result,{version:recognitionCheckpointVersion,status:staged.execution.status,
   planDigest:staged.planDigest,replayed:false,asOfRevision:recorded.dataRevision,historical:false,understandingCalls:0})||
  reply.id!==checkpoint.head||reply.answer.mode!=='deterministic'||reply.answer.generation!==recorded.generation||
  reply.answer.revision!==recorded.dataRevision||reply.answer.computedAt!==recorded.asOf||
  reply.answer.report?.version!=='cashneuro-report/1'||reply.answer.proposal!==undefined)return null;
 const chain=restored&&parent?.label&&root?restoreRecognitionSectionChain(source,recorded,root.chain,parent.checkpoint,parent.label,root,budget,parent.chain):
  parent?extendRecognitionSectionChainEdit(source,recorded,parent.chain,parent.checkpoint,parent.planDigest,budget):
  proveRecognitionSectionChain(source,recorded,budget);
 if(!chain||!same(staged.outcomes,chain.nodes.map(n=>({id:n.id,status:'semantic_ready',nodes:[n]})))||
   reply.answer.report.sections.length!==chain.nodes.length)return null;
 const ports={...recognitionSectionChainPorts(chain),current:async()=>true};
 const built=await compileRecognitionPlan({...source.frame,basis:recorded,nodes:chain.nodes,bindings:chain.links.map(x=>x.binding)},ports,budget);
 const old=built.envelope,run=staged.execution;
 if(!old||old.planDigest!==staged.planDigest||run.outputs.length!==chain.nodes.length)return null;
 if(run.status==='partial'){
  // Only fully source-proved read-only native DAGs. Reproduce the exact
  // unavailable/independent branches of the archived proof in this budget.
  // Never feed an archived partial amount or error into the next calculation.
  const repro=await executeRecognitionPlan(old,{...ports,claimExecution:async()=>true,classifyError:async()=>'global' as const},budget);
  if(!same(repro,run))return null;
 }else if(!same(run.metrics,{invocations:chain.nodes.length,materializations:chain.links.length})||
  !same(run.nodeStates,chain.nodes.map(n=>[n.id,'ok'])))return null;
 for(const [i,n] of chain.nodes.entries()){
  budget.tick();
  const r=run.outputs[i],v=r?.outputs[0]?.fact,section=reply.answer.report.sections[i];
  if(!r||r.id!==n.id||r.outputs.length!==1||r.outputs[0]!.key!==recognitionResultKey||!section||section.index!==i+1)return null;
  if(run.status==='partial'&&v?.quality==='unavailable'){
   if(!keys(section,['index','label','error'])||section.error?.code!=='UNAVAILABLE')return null;
   continue;
  }
  if(r.status!=='ok'||
   !v||v.quality!=='exact'||v.type!=='display_result'||v.role!=='display'||v.referenceEligible||
   v.basisDigest!==prior.recordedBasisDigest||v.provenance.basisDigest!==prior.recordedBasisDigest||
   v.provenance.stepId!==n.id||v.provenance.planDigest!==old.planDigest||v.provenance.owner!==n.operation||
   v.provenance.registryHash!==recognitionWire.registryHash||v.provenance.locator!=='native_result'||v.provenance.variant!==n.variant||
   !hash(v.provenance.inputDigest)||!Array.isArray(v.provenance.sourceReceipts)||
   v.provenance.sourceReceipts.length!==chain.links.filter(l=>l.binding.consumer===n.id).length||!v.provenance.sourceReceipts.every(hash)||
   !same(v.value,reply.answer.report.sections[i]?.calculation))return null;
 }
 return {chain,checkpoint,planDigest:old.planDigest,asOf:recorded.asOf,label};
}

/** Recompile the original and the authenticated edits in order. Only source
 * parameters survive the chain. Stored numeric results never feed a new plan. */
export async function prepareRecognitionSectionChainEdit(history:readonly SourceRecord[],source:RecognitionExtractionSource,basis:JsonObject,
 budget:RecognitionWorkBudget,restore:boolean){
 const previous=history.at(-1)?.prior,marked=restore?'sectionChainRestore':'sectionChainEdit';
 const version=restore?recognitionSectionChainRestoreVersion:recognitionSectionChainEditVersion;
 if(!previous||history.length>recognitionSectionChainEditLimit+1||!isIssuedRecognitionExtractionSource(source)||
  !keys(basis,[...basisKeys,marked])||basis[marked]!==version||basis.checkpointHead!==previous.checkpoint.head||
  basis.checkpointMac!==previous.checkpoint.mac||basis.certificate!==recognitionDigest(null)||!recognitionHasUnfilteredLedgerScope(basis))return null;
 try{
  let root:Graph|undefined,parent:Graph|undefined;
  for(const record of history){
   const graph=await checkSavedSectionGraph(record,basis,budget,parent,root);
   if(!graph)return null;
   root??=graph;parent=graph;
  }
  if(!root||!parent)return null;
  if(restore){
   const label=previous.sectionReportLabel;
   return label?restoreRecognitionSectionChain(source,basis,root.chain,parent.checkpoint,label,root,budget,parent.chain):null;
  }
  return extendRecognitionSectionChainEdit(source,basis,parent.chain,parent.checkpoint,parent.planDigest,budget);
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return null;throw e;}
}
