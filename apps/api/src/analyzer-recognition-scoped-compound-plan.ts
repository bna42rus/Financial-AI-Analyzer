import {isDeepStrictEqual as same} from 'node:util';
import {canonicalScopedCompoundIds} from './analyzer-recognition-scoped-compound-lineage.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan} from './analyzer-recognition-execute.ts';
import type {RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {recognitionGlossaryDefinitionText,recognitionGlossaryExecutionKey,recognitionGlossaryPorts} from './analyzer-recognition-glossary.ts';
import {verifyRecognitionLedgerCandidate} from './analyzer-recognition-ledger-binding.ts';
import {recognitionExactLedgerReferenceIssuer,recognitionLedgerExecutionPorts} from './analyzer-recognition-ledger-execution.ts';
import {recognitionLedgerTotalMetadata} from './analyzer-recognition-ledger-display.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from './analyzer-recognition-plan.ts';
import type {SealedRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {readRecognitionLedgerRows,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {readRecognitionScopedPublicConceptOfflineReceipt,readRecognitionScopedPublicConceptProof} from './analyzer-recognition-scoped-public-concept.ts';
import type {RecognitionScopedPublicConceptGrant,RecognitionScopedPublicConceptProof} from './analyzer-recognition-scoped-public-concept.ts';
import {claimApplicationScopedNativeWork,hasApplicationScopedWitness,readRecognitionDurableScopedConcept,recognitionDurableScopedConceptVersion,recheckRecognitionDurableScopedConcept}
 from './analyzer-recognition-scoped-concept-durable.ts';
import type {RecognitionDurableScopedConceptWitness} from './analyzer-recognition-scoped-concept-durable.ts';
import {matchesRecognitionDurableScopedCompoundPresentation,recognitionDurableScopedCompoundAnswerVersion,
 recognitionDurableScopedCompoundManifestVersion,recognitionDurableScopedCompoundScopeDigest}
 from './analyzer-recognition-scoped-compound-durable-presentation.ts';
import type {RecognitionDurableScopedCompoundAnswer,RecognitionDurableScopedCompoundManifest,RecognitionDurableScopedCompoundSettlementPins}
 from './analyzer-recognition-scoped-compound-durable-presentation.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,RecognitionPlan} from './analyzer-recognition-wire.ts';

export const recognitionScopedCompoundPlanVersion='cashneuro-recognition-scoped-compound-plan/1';
export const recognitionScopedCompoundResultVersion='cashneuro-recognition-scoped-compound-result/1';
const nativeOutput='report.total';
const nativeKey=recognitionExecutionKey({action:'compute',subject:'report',operation:'sum'});
type Span=Readonly<{start:number;end:number}>;
type NativeLineage=NonNullable<Awaited<ReturnType<NonNullable<ReturnType<typeof recognitionExactLedgerReferenceIssuer>>['currentLineage']>>>;
type Port=RecognitionPlanPorts;
type PlanCheck=Parameters<typeof compileRecognitionPlan>[1];
type ResultView=RecognitionScopedCompoundResultView;
type CompoundContext=Pick<Parameters<typeof recognitionLedgerExecutionPorts>[0],'basis'|'within'|'readExactLedgerCalendar'>;
type Section=Readonly<{nodeId:string;planDigest:string;sourceDigest:string;extent:Span}>;
type CompoundGraph=Readonly<{
 frame:RecognitionSourceFrame;partitionDigest:string;plan:Readonly<RecognitionPlan>;
 outerPlanDigest:string;registryHash:string;native:Section;glossary:Section;
}>;
export type ScopedCompoundPlanProof=Readonly<CompoundGraph&{version:typeof recognitionScopedCompoundPlanVersion}>;
export type RecognitionScopedCompoundResultView=Readonly<{
 version:typeof recognitionScopedCompoundResultVersion;frame:RecognitionSourceFrame;partitionDigest:string;
 outerPlanDigest:string;registryHash:string;resultDigest:string;interpretationReceiptDigest:string|null;
 native:Readonly<{nodeId:string;planDigest:string;receiptDigest:string;metric:'expenses'|'income';
  period:Readonly<{start:string;end:string}>;totalMinor:string;count:number;windowDigest:string;contributorDigest:string;
  transactions:readonly string[];statementFiles:readonly string[]}>;
 glossary:Readonly<{nodeId:string;planDigest:string;sourceDigest:string;receiptDigest:string;concept:string;definition:string;
  definitionDigest:string;route:'local'|'interpret'}>;
}>;
export type ScopedCompoundResultProof=Readonly<Pick<ResultView,'version'|'frame'|'resultDigest'>>;
type Ready=NonNullable<ReturnType<typeof readRecognitionScopedPublicConceptProof>>;
type CompoundScope=Readonly<{
 source:RecognitionExtractionSource;basis:JsonObject;grant:RecognitionScopedPublicConceptGrant;ready:RecognitionScopedPublicConceptProof;
 current:()=>Promise<boolean>;
}>;
type Internal=Readonly<CompoundScope&{
 nativePlan:SealedRecognitionPlan;glossaryPlan:SealedRecognitionPlan;union:SealedRecognitionPlan;
 glossaryPorts:ReturnType<typeof recognitionGlossaryPorts>;interpretationReceiptDigest:string|null;
}>;
type InternalResult=Readonly<{plan:ScopedCompoundPlanProof;view:ResultView;lineage:NativeLineage;
 refresh:(budget:RecognitionWorkBudget)=>Promise<NativeLineage|null>}>;
const issued=new WeakMap<ScopedCompoundPlanProof,Internal>();
const results=new WeakMap<ScopedCompoundResultProof,InternalResult>();
const used=new WeakSet<ScopedCompoundPlanProof>();
const digest=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{64}$/u.test(x)&&x.length===64;
const frameMatches=(frame:RecognitionSourceFrame,other:RecognitionSourceFrame)=>
 frame.requestId===other.requestId&&frame.basisDigest===other.basisDigest&&frame.sourceDigest===other.sourceDigest;
const fits=(area:Span,span:Span)=>area.start<=span.start&&span.start<span.end&&span.end<=area.end;
const fixed=(id:string,output:string)=>({ref:id,output});
const denied=()=>{throw new TypeError('ANALYZER_SCOPED_COMPOUND_PORT_DENIED');};

function live(s:Pick<CompoundScope,'source'|'basis'|'grant'|'ready'>){
 return isIssuedRecognitionExtractionSource(s.source)&&
  readRecognitionScopedPublicConceptProof(s.ready,s.grant,s.source,s.basis);
}
function coherent(w:Ready,source:RecognitionExtractionSource,basis:JsonObject,grant:RecognitionScopedPublicConceptGrant,ready:RecognitionScopedPublicConceptProof){
 const n=w.native.node,g=w.glossary.node;
 const nativeScope=readRecognitionLedgerRows(n.conditions?.rows);
 return w.nativeSource===source&&frameMatches(grant.frame,source.frame)&&frameMatches(ready.frame,source.frame)&&basis.registryHash===recognitionWire.registryHash&&
  basis.registryVersion===recognitionWire.registry.version&&typeof basis.ownerId==='string'&&!!basis.ownerId&&
  typeof basis.chatId==='string'&&!!basis.chatId&&typeof basis.chatEpoch==='string'&&!!basis.chatEpoch&&
  typeof basis.generation==='string'&&!!basis.generation&&basis.checkpointHead===null&&basis.checkpointMac===null&&
  basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&digest(grant.partitionDigest)&&ready.partitionDigest===grant.partitionDigest&&
  frameMatches(w.native.frame,source.frame)&&isIssuedRecognitionExtractionSource(w.glossarySource)&&
  frameMatches(w.glossary.frame,w.glossarySource.frame)&&w.glossary.frame.basisDigest===source.frame.basisDigest&&
  w.glossary.frame.requestId===source.frame.requestId&&w.glossary.frame.sourceDigest!==source.frame.sourceDigest&&
  w.nativeExtent.start===0&&w.nativeExtent.end>0&&w.nativeExtent.end===w.separatorExtent.start&&
  w.separatorExtent.start<w.separatorExtent.end&&w.separatorExtent.end===w.glossaryExtent.start&&
  w.glossaryExtent.start<w.glossaryExtent.end&&w.glossaryExtent.end===source.evidence.text.length&&
  w.native.obligations.length>0&&w.native.obligations.every(o=>o.atom.branch===n.id&&fits(w.nativeExtent,o))&&w.glossaryObligations.length>0&&
  w.glossaryObligations.every(o=>o.atom.branch===g.id&&fits(w.glossaryExtent,o))&&
  source.evidence.text.slice(w.glossaryExtent.start,w.glossaryExtent.end)===w.glossarySource.evidence.text&&
  n.id!==g.id&&n.visible&&g.visible&&n.proof==='true'&&w.native.mode==='standalone'&&
  (w.glossaryOffer.route==='local'?ready.kind==='local'&&g.proof==='true':ready.kind==='test_only_interpretation'&&g.proof==='model_only')&&
  !n.blocked&&!g.blocked&&!n.internal&&!g.internal&&recognitionExecutionKey(n)===nativeKey&&
  (n.parameters?.['analysis.metric']==='expenses'||n.parameters?.['analysis.metric']==='income')&&
  Object.keys(n.parameters??{}).length===1&&!!nativeScope&&!nativeScope.bank&&
  recognitionExecutionKey(g)===recognitionGlossaryExecutionKey&&same(n.requestedOutputs,[nativeOutput])&&
  same(g.requestedOutputs,[recognitionResultKey]);
}
const holdOnly=(plan:SealedRecognitionPlan,frame:RecognitionSourceFrame,nodes:readonly VerifiedRecognitionNode[],outputs:readonly ReturnType<typeof fixed>[])=>
 frameMatches(plan,frame)&&plan.registryHash===recognitionWire.registryHash&&same(plan.nodes,nodes)&&
 !plan.bindings.length&&!plan.blocked.length&&!plan.pruned.length&&plan.plan.steps.length===nodes.length&&
 same(plan.visibleRoots,nodes.map(n=>n.id))&&same(plan.plan.outputs,outputs)&&recognitionDigest(plan.plan)===plan.planDigest;

const authorityCurrent=async(s:CompoundScope)=>
 !!live(s)&&await s.current()===true&&!!live(s);

// Internal compiler only. Public entrypoints must first establish their
// lane's independent interpreted/local authority; this is not a token issuer.
async function compileScopedCompoundCore(scope:CompoundScope,interpretationReceiptDigest:string|null,budget:RecognitionWorkBudget){
 const {grant,ready,source,basis}=scope,w=live(scope);
 if(!w||!coherent(w,source,basis,grant,ready)||!await authorityCurrent(scope))return null;
 const n=w.native.node,g=w.glossary.node,nativeFrame=source.frame,glossaryFrame=w.glossarySource.frame;
 const nOutput=fixed(n.id,nativeOutput),gOutput=fixed(g.id,recognitionResultKey);
 try{
  budget.tick();
  const glossaryPorts=recognitionGlossaryPorts(w.glossary);
  const seal=(nodes:readonly VerifiedRecognitionNode[],frame:RecognitionSourceFrame,verifyNode:PlanCheck['verifyNode'])=>
   compileRecognitionPlan({nodes,bindings:[],basis,requestId:frame.requestId,sourceDigest:frame.sourceDigest},
    {current:async actual=>frameMatches(actual,frame)&&await authorityCurrent(scope),verifyNode,verifyBinding:async()=>false},budget);
  const verifyNative:PlanCheck['verifyNode']=async(node,d,frame,work)=>{
   work.tick();
   return frameMatches(frame,nativeFrame)&&!!live(scope)&&same(node,n)&&d.owner==='ledger'&&d.adapter==='ledger'&&d.key===nativeKey&&
    d.outputs.some(o=>o.key===nativeOutput&&o.type==='quantity_from_metric')&&verifyRecognitionLedgerCandidate(w.native,w.native.expectedTask,work);
  };
  const nativePlan=(await seal([n],nativeFrame,verifyNative)).envelope;
  const glossaryPlan=(await seal([g],glossaryFrame,glossaryPorts.verifyNode)).envelope;
  const union=(await seal([n,g],nativeFrame,(node,d,frame,work)=>node.id===n.id?verifyNative(node,d,frame,work):
   frameMatches(frame,nativeFrame)&&!!live(scope)&&node.id===g.id?
    glossaryPorts.verifyNode(node,d,{...frame,sourceDigest:glossaryFrame.sourceDigest},work):Promise.resolve(false))).envelope;
  if(!nativePlan||!glossaryPlan||!union||!holdOnly(nativePlan,nativeFrame,[n],[nOutput])||
     !holdOnly(glossaryPlan,glossaryFrame,[g],[gOutput])||!holdOnly(union,nativeFrame,[n,g],[nOutput,gOutput])||
     !same(union.plan.steps,[...nativePlan.plan.steps,...glossaryPlan.plan.steps])||!await authorityCurrent(scope))return null;
  const describe=(plan:SealedRecognitionPlan,node:VerifiedRecognitionNode,extent:Span)=>{
   const step=plan.plan.steps[0]!,d=recognitionStepDescriptor(plan,step);
   if(step.id!==node.id||d.key!==recognitionExecutionKey(node))return denied();
   return {nodeId:node.id,planDigest:plan.planDigest,sourceDigest:plan.sourceDigest,extent};
  };
  const graph:CompoundGraph=freezeRecognitionValue({frame:source.frame,partitionDigest:grant.partitionDigest,plan:union.plan,
   outerPlanDigest:union.planDigest,registryHash:union.registryHash,
   native:describe(nativePlan,n,w.nativeExtent),glossary:describe(glossaryPlan,g,w.glossaryExtent)});
  const internal:Internal={...scope,nativePlan,glossaryPlan,glossaryPorts,union,interpretationReceiptDigest};
  return {graph,internal};
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

 /** The unchanged detached local/offline lane. Neither a durable-looking
 * shape nor a copied D46 proof can replace its authentic in-process receipt. */
export async function compileRecognitionScopedCompoundPlan(grant:RecognitionScopedPublicConceptGrant,ready:RecognitionScopedPublicConceptProof,
 source:RecognitionExtractionSource,basis:JsonObject,current:()=>Promise<boolean>,budget:RecognitionWorkBudget):Promise<ScopedCompoundPlanProof|null>{
 const scope={grant,ready,source,basis,current},w=live(scope);
 if(!w)return null;
 const receipt=readRecognitionScopedPublicConceptOfflineReceipt(ready,grant,source,basis);
 if(w.glossaryOffer.route==='interpret'?!receipt||receipt.status!=='settled_verified'||receipt.reservations!==1||receipt.dispatches!==1||
    !frameMatches(receipt.parent,source.frame)||receipt.partitionDigest!==grant.partitionDigest||!digest(receipt.digest):receipt!==null)return null;
 const compiled=await compileScopedCompoundCore(scope,receipt?.digest??null,budget);
 if(!compiled)return null;
 const plan:ScopedCompoundPlanProof=freezeRecognitionValue({...compiled.graph,version:recognitionScopedCompoundPlanVersion});
 issued.set(plan,compiled.internal);
 return plan;
}

export function isIssuedRecognitionScopedCompoundPlan(plan:ScopedCompoundPlanProof,source:RecognitionExtractionSource,basis:JsonObject){
 const s=issued.get(plan);
 return !!s&&s.source===source&&recognitionDigest(basis)===plan.frame.basisDigest&&!!live(s);
}
const one=(run:Awaited<ReturnType<typeof executeRecognitionPlan>>,id:string,key:string)=>{
 const o=run.outputs[0];
 return run.status==='ok'&&same(run.nodeStates,[[id,'ok']])&&run.metrics.invocations===1&&run.metrics.materializations===0&&
  run.outputs.length===1&&o?.id===id&&o.status==='ok'&&o.outputs.length===1&&o.outputs[0]?.key===key&&o.outputs[0].fact.quality==='exact'?
  o.outputs[0]:null;
};
// Both lanes use the same intact native and glossary execution adapters.
const exactContext=(plan:CompoundGraph,context:CompoundContext)=>context.readExactLedgerCalendar&&
 recognitionDigest(context.basis)===plan.frame.basisDigest;
async function executeScopedCompoundCore(plan:CompoundGraph,s:Internal,context:CompoundContext,claimOuter:()=>Promise<boolean>,
 budget:RecognitionWorkBudget){
 const w=live(s);
 if(!w||!exactContext(plan,context)||!await authorityCurrent(s)||await claimOuter()!==true||!await authorityCurrent(s))return null;
 const basis=s.nativePlan.basis;
 const ledger=recognitionLedgerExecutionPorts({basis,within:context.within,readExactLedgerCalendar:context.readExactLedgerCalendar,
  readRecognitionExtraction:async()=>await authorityCurrent(s)?{status:'issued',source:s.source}:{status:'unresolved',reason:'scoped_compound_retired'}},
  false,s.source);
 const issuer=recognitionExactLedgerReferenceIssuer(ledger);
 if(!issuer?.owns(s.source))return null;
 const guarded=(child:SealedRecognitionPlan):Pick<Port,'current'|'claimExecution'|'classifyError'>=>{
  let claimed=false;
  return {current:async checked=>checked===child&&await authorityCurrent(s),classifyError:async()=>'global',
   claimExecution:async checked=>{
    if(claimed||checked!==child)return false;
    claimed=true;
    return authorityCurrent(s);
   }};
 };
 const nativePlan=s.nativePlan;
 const executed=await executeRecognitionPlan(nativePlan,{...ledger,...guarded(nativePlan),
  verifyResultBinding:async()=>false,materialize:async()=>denied(),
  async validateMaterialized(step,d,sources,checked,work){
   work.tick();
   return checked===nativePlan&&!sources.length&&same(step,nativePlan.plan.steps[0])&&d.owner==='ledger'&&d.key===nativeKey&&await authorityCurrent(s);
  }},budget);
 const n=one(executed,plan.native.nodeId,nativeOutput),fact=n?.fact;
 if(!n||!fact||fact.quality!=='exact'||!fact.referenceEligible||!issuer.matches(nativePlan,fact))return null;
 const metadata=recognitionLedgerTotalMetadata(n),p=fact.provenance,period=readRecognitionLedgerRows(w.native.node.conditions?.rows)?.period;
 const metric=metadata?.query.metric;
 if(!metadata||!period||typeof period.start!=='string'||typeof period.end!=='string'||metric!=='expenses'&&metric!=='income'||metadata.query.filter.bankId||
    p.planDigest!==nativePlan.planDigest||p.basisDigest!==plan.frame.basisDigest||p.registryHash!==plan.registryHash||
    p.stepId!==plan.native.nodeId||p.accessRevision!==basis.accessRevision||p.dataRevision!==basis.dataRevision||
    !same(p.period,period)||p.inputDigest!==recognitionDigest(nativePlan.plan.steps[0]!))return null;

 const glossaryPlan=s.glossaryPlan;
 const explained=await executeRecognitionPlan(glossaryPlan,{...s.glossaryPorts,...guarded(glossaryPlan)},budget);
 const out=one(explained,plan.glossary.nodeId,recognitionResultKey),explanation=out?.fact;
 if(!out||!explanation||explanation.quality!=='exact'||explanation.referenceEligible||!await authorityCurrent(s))return null;
 const text=recognitionGlossaryDefinitionText(w.glossary,{key:out.key,fact:explanation}),g=explanation.provenance;
 if(!text||typeof g.term!=='string'||g.planDigest!==glossaryPlan.planDigest||g.basisDigest!==plan.frame.basisDigest||
    g.registryHash!==plan.registryHash||g.inputDigest!==recognitionDigest(glossaryPlan.plan.steps[0]!)||
    g.definitionDigest!==recognitionDigest(text))return null;

 const refresh=async(work:RecognitionWorkBudget)=>{
  if(!await authorityCurrent(s))return null;
  const fresh=await issuer.currentLineage(nativePlan,fact,work);
  if(!fresh||!await authorityCurrent(s))return null;
  // Native receipts authenticate a sorted transaction-set digest, even when
  // the live graph enumerates links in account/date order. Normalize only
  // these currently verified *new plan* pins, never a stored signed receipt.
  const transactions=canonicalScopedCompoundIds(fresh.transactions),statements=canonicalScopedCompoundIds(fresh.statements);
  return transactions&&statements?Object.freeze({...fresh,transactions,statements}):null;
 };
 const lineage=await refresh(budget);
 if(!lineage||
    !digest(lineage.manifestDigest)||!digest(lineage.contributorDigest)||!same(p.dependencyDigest,recognitionDigest(lineage.transactions))||
    !await authorityCurrent(s))return null;
 const evidence={version:recognitionScopedCompoundResultVersion,frame:plan.frame,partitionDigest:plan.partitionDigest,
  outerPlanDigest:s.union.planDigest,registryHash:plan.registryHash,interpretationReceiptDigest:s.interpretationReceiptDigest,
  native:{nodeId:plan.native.nodeId,planDigest:nativePlan.planDigest,receiptDigest:recognitionDigest(n),metric,period:{start:period.start,end:period.end},
   totalMinor:metadata.analysis.sum,count:metadata.analysis.count,windowDigest:lineage.manifestDigest,contributorDigest:lineage.contributorDigest,
   transactions:lineage.transactions,statementFiles:lineage.statements},
  glossary:{nodeId:plan.glossary.nodeId,planDigest:glossaryPlan.planDigest,sourceDigest:glossaryPlan.sourceDigest,
   receiptDigest:recognitionDigest(out),concept:g.term,definition:text,definitionDigest:g.definitionDigest,route:w.glossaryOffer.route}} as const;
 return {evidence,lineage,refresh};
}

/** One authenticated whole-plan claim for the existing offline lane.
 * Failure of either actual result or fresh native manifest blocks both. */
export async function executeRecognitionScopedCompoundPlan(plan:ScopedCompoundPlanProof,context:CompoundContext,
 claimOuter:(plan:ScopedCompoundPlanProof)=>Promise<boolean>,budget:RecognitionWorkBudget):Promise<ScopedCompoundResultProof|null>{
 const s=issued.get(plan);
 if(!s||!live(s)||used.has(plan)||!exactContext(plan,context))return null;
 used.add(plan); // before any await, including the outer claim
 const completed=await executeScopedCompoundCore(plan,s,context,()=>claimOuter(plan),budget);
 if(!completed)return null;
 const {evidence,lineage,refresh}=completed;
 const view:ResultView=freezeRecognitionValue({...evidence,resultDigest:recognitionDigest(evidence)});
 const result=Object.freeze({version:view.version,frame:view.frame,resultDigest:view.resultDigest});
 results.set(result,{plan,view,lineage,refresh});
 return result;
}

/** C10 may inspect only the exact opaque C09 handle and parent. A JSON
 * reconstruction (even byte-identical) proves neither execution nor access. */
export function readRecognitionScopedCompoundResult(result:ScopedCompoundResultProof,plan:ScopedCompoundPlanProof,source:RecognitionExtractionSource,basis:JsonObject):ResultView|null{
 const issuedResult=results.get(result);
 return issuedResult?.plan===plan&&isIssuedRecognitionScopedCompoundPlan(plan,source,basis)?issuedResult.view:null;
}

export async function recheckRecognitionScopedCompoundResult(result:ScopedCompoundResultProof,plan:ScopedCompoundPlanProof,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const saved=results.get(result);
 if(!saved||!readRecognitionScopedCompoundResult(result,plan,source,basis))return null;
 const fresh=await saved.refresh(budget);
 return fresh&&same(saved.lineage,fresh)?readRecognitionScopedCompoundResult(result,plan,source,basis):null;
}


export const recognitionDurableScopedCompoundPlanVersion='cashneuro-recognition-scoped-compound-durable-plan/1';
export const recognitionDurableScopedCompoundResultVersion='cashneuro-recognition-scoped-compound-durable-result/1';
export type ScopedDurableCompoundPlanProof=Readonly<CompoundGraph&{
 version:typeof recognitionDurableScopedCompoundPlanVersion;settlementDigest:string;
}>;
export type ScopedDurableCompoundResultProof=Readonly<{
 version:typeof recognitionDurableScopedCompoundResultVersion;frame:RecognitionSourceFrame;resultDigest:string;
}>;
export type RecognitionDurableScopedCompoundResultView=Readonly<{
 manifest:RecognitionDurableScopedCompoundManifest;
 answer:RecognitionDurableScopedCompoundAnswer;native:ResultView['native'];glossary:ResultView['glossary'];
}>;
type Durable=Readonly<{internal:Internal;witness:RecognitionDurableScopedConceptWitness;
 settlement:RecognitionDurableScopedCompoundSettlementPins;publicationScopeDigest:string}>;
const durablePlans=new WeakMap<ScopedDurableCompoundPlanProof,Durable>();
const durableResults=new WeakMap<ScopedDurableCompoundResultProof,Readonly<{
 plan:ScopedDurableCompoundPlanProof;view:RecognitionDurableScopedCompoundResultView;
 lineage:NativeLineage;refresh:(budget:RecognitionWorkBudget)=>Promise<NativeLineage|null>;
}>>();
// A second issue of the same PostgreSQL receipt can have a new source
// object. Consume by exact owned outer request, not by wrapper identity.
// This fixture-only set never evicts into a retry; cold-process C10 still
// needs its own durable claim and must not run this as a transcript reader.
const usedDurableSlots=new Set<string>();
const maxFixtureScopedExecutions=4096;

function durableBinding(witness:RecognitionDurableScopedConceptWitness,grant:RecognitionScopedPublicConceptGrant,
 source:RecognitionExtractionSource,basis:JsonObject){
 const pins=readRecognitionDurableScopedConcept(witness,grant,source,basis);
 if(!pins||pins.bindingVersion!==recognitionDurableScopedConceptVersion||!frameMatches(pins.parentFrame,source.frame)||
    pins.scopeDigest!==recognitionDigest([basis.ownerId!,basis.chatId!,basis.chatEpoch!,basis.generation!])||
    ![pins.bindingDigest,pins.settlementDigest,pins.requestFingerprint,pins.quoteWireDigest,pins.callFingerprint,pins.acceptedSemanticDigest].every(digest)||
    readRecognitionScopedPublicConceptOfflineReceipt(pins.scopedProof,grant,source,basis)!==null)return null;
 const w=readRecognitionScopedPublicConceptProof(pins.scopedProof,grant,source,basis);
 return w?.glossaryOffer.route==='interpret'&&recognitionDigest(w.glossary.semantic)===pins.acceptedSemanticDigest?pins:null;
}

/** Separate durable test lane. The witness comes only from the actual
 * owner/lease/session-gated pending+settled join. A canned/offline result,
 * serializable digest, raw model reply or caller current() cannot open it. */
export async function compileRecognitionDurablyScopedCompoundPlan(witness:RecognitionDurableScopedConceptWitness,
 grant:RecognitionScopedPublicConceptGrant,source:RecognitionExtractionSource,basis:JsonObject,
 current:()=>Promise<boolean>,budget:RecognitionWorkBudget):Promise<ScopedDurableCompoundPlanProof|null>{
 const p=durableBinding(witness,grant,source,basis),publicationScopeDigest=recognitionDurableScopedCompoundScopeDigest(basis);
 if(!p||!publicationScopeDigest)return null;
 const scope={grant,source,basis,ready:p.scopedProof,current:async()=>{
  if(await current()!==true||!await recheckRecognitionDurableScopedConcept(witness,grant,source,basis))return false;
  const fresh=durableBinding(witness,grant,source,basis);
  return !!fresh&&fresh.scopedProof===p.scopedProof&&same(fresh,p);
 }};
 const compiled=await compileScopedCompoundCore(scope,p.settlementDigest,budget);
 if(!compiled)return null;
 const settlement=freezeRecognitionValue({bindingVersion:p.bindingVersion,bindingDigest:p.bindingDigest,
  settlementDigest:p.settlementDigest,requestFingerprint:p.requestFingerprint,quoteWireDigest:p.quoteWireDigest,callFingerprint:p.callFingerprint,
  bindingScopeDigest:p.scopeDigest,acceptedSemanticDigest:p.acceptedSemanticDigest});
 const plan:ScopedDurableCompoundPlanProof=freezeRecognitionValue({...compiled.graph,version:recognitionDurableScopedCompoundPlanVersion,
  settlementDigest:settlement.settlementDigest});
 durablePlans.set(plan,{internal:compiled.internal,witness,settlement,publicationScopeDigest});
 return plan;
}

export async function executeRecognitionDurablyScopedCompoundPlan(plan:ScopedDurableCompoundPlanProof,context:CompoundContext,
 claimOuter:(plan:ScopedDurableCompoundPlanProof)=>Promise<boolean>,budget:RecognitionWorkBudget):Promise<ScopedDurableCompoundResultProof|null>{
 const state=durablePlans.get(plan),s=state?.internal;
 if(!state||!s||hasApplicationScopedWitness(state.witness)||!live(s)||!exactContext(plan,context))return null;
 const key=recognitionDigest({ownerId:s.basis.ownerId!,requestId:plan.frame.requestId});
 if(usedDurableSlots.size>=maxFixtureScopedExecutions||usedDurableSlots.has(key))return null;
 usedDurableSlots.add(key); // before any await, including the outer claim
 return executeDurableCompoundWithClaim(plan,context,state,()=>claimOuter(plan),budget);
}
/** An application witness cannot fall back to the process-local fixture gate;
 * neither an ordinary object nor a caller's boolean supplies durable authority. */
export async function executeRecognitionApplicationCompoundPlan(plan:ScopedDurableCompoundPlanProof,context:CompoundContext,
 authorize:(db:import('pg').PoolClient)=>Promise<void>,budget:RecognitionWorkBudget):Promise<ScopedDurableCompoundResultProof|null>{
 const state=durablePlans.get(plan);
 if(!state||!hasApplicationScopedWitness(state.witness)||!live(state.internal)||!exactContext(plan,context))return null;
 return executeDurableCompoundWithClaim(plan,context,state,()=>claimApplicationScopedNativeWork(state.witness,plan.outerPlanDigest,authorize),budget);
}
async function executeDurableCompoundWithClaim(plan:ScopedDurableCompoundPlanProof,context:CompoundContext,state:Durable,claim:()=>Promise<boolean>,budget:RecognitionWorkBudget){
 const s=state.internal;
 const completed=await executeScopedCompoundCore(plan,s,context,claim,budget);
 if(!completed)return null;
 const {evidence,lineage,refresh}=completed,{native,glossary}=evidence;
 if(glossary.route!=='interpret'||evidence.interpretationReceiptDigest!==state.settlement.settlementDigest)return null;
 const answer:RecognitionDurableScopedCompoundAnswer=freezeRecognitionValue({version:recognitionDurableScopedCompoundAnswerVersion,sections:[
  {kind:'certified_ledger_total',metric:native.metric,period:native.period,totalMinor:native.totalMinor,count:native.count},
  {kind:'public_catalog_definition',concept:glossary.concept,definition:glossary.definition},
 ]});
 const pins={version:recognitionDurableScopedCompoundManifestVersion,frame:plan.frame,partitionDigest:plan.partitionDigest,
  outerPlanDigest:plan.outerPlanDigest,registryHash:plan.registryHash,publicationScopeDigest:state.publicationScopeDigest,
  settlement:state.settlement,
  native:{role:'certified_ledger_total',nodeId:native.nodeId,planDigest:native.planDigest,receiptDigest:native.receiptDigest,
   windowDigest:native.windowDigest,contributorDigest:native.contributorDigest,transactionsDigest:recognitionDigest(native.transactions),
   statementFilesDigest:recognitionDigest(native.statementFiles)},
  glossary:{role:'public_catalog_definition',nodeId:glossary.nodeId,planDigest:glossary.planDigest,sourceDigest:glossary.sourceDigest,
   receiptDigest:glossary.receiptDigest,definitionDigest:glossary.definitionDigest},canonicalAnswerDigest:recognitionDigest(answer)} as const;
 const manifest:RecognitionDurableScopedCompoundManifest=freezeRecognitionValue({...pins,resultDigest:recognitionDigest(pins)});
 if(!matchesRecognitionDurableScopedCompoundPresentation(manifest,answer,s.basis)||!await authorityCurrent(s))return null;
 const handle:ScopedDurableCompoundResultProof=Object.freeze({version:recognitionDurableScopedCompoundResultVersion,frame:plan.frame,resultDigest:manifest.resultDigest});
 durableResults.set(handle,{plan,view:freezeRecognitionValue({manifest,answer,native,glossary}),lineage,refresh});
 return handle;
}

/** Stage inspection only. A durable C10 writer must call recheck inside its
 * own still-current fenced publication transaction; reading this handle is
 * never authorization to disclose or restore saved state. */
export function readRecognitionDurablyScopedCompoundResult(result:ScopedDurableCompoundResultProof,plan:ScopedDurableCompoundPlanProof,
 source:RecognitionExtractionSource,basis:JsonObject):RecognitionDurableScopedCompoundResultView|null{
 const saved=durableResults.get(result),d=durablePlans.get(plan),s=d?.internal;
 return saved?.plan===plan&&d&&s?.source===source&&
  durableBinding(d.witness,s.grant,source,basis)?.scopedProof===s.ready?saved.view:null;
}

export async function recheckRecognitionDurablyScopedCompoundResult(result:ScopedDurableCompoundResultProof,plan:ScopedDurableCompoundPlanProof,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const saved=durableResults.get(result);
 if(!saved||!readRecognitionDurablyScopedCompoundResult(result,plan,source,basis))return null;
 const fresh=await saved.refresh(budget);
 return fresh&&same(saved.lineage,fresh)?readRecognitionDurablyScopedCompoundResult(result,plan,source,basis):null;
}
