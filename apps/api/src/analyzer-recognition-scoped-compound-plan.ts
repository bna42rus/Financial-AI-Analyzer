import {isDeepStrictEqual as same} from 'node:util';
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
type Context=Pick<Parameters<typeof recognitionLedgerExecutionPorts>[0],'basis'|'within'|'readExactLedgerCalendar'>;
type Section=Readonly<{nodeId:string;planDigest:string;sourceDigest:string;extent:Span}>;
export type ScopedCompoundPlanProof=Readonly<{
 version:typeof recognitionScopedCompoundPlanVersion;frame:RecognitionSourceFrame;partitionDigest:string;plan:Readonly<RecognitionPlan>;
 outerPlanDigest:string;registryHash:string;
 native:Section;glossary:Section;
}>;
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
type Internal=Readonly<{
 source:RecognitionExtractionSource;basis:JsonObject;grant:RecognitionScopedPublicConceptGrant;ready:RecognitionScopedPublicConceptProof;
 nativePlan:SealedRecognitionPlan;glossaryPlan:SealedRecognitionPlan;union:SealedRecognitionPlan;
 glossaryPorts:ReturnType<typeof recognitionGlossaryPorts>;current:()=>Promise<boolean>;interpretationReceiptDigest:string|null;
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

function live(s:Pick<Internal,'source'|'basis'|'grant'|'ready'>){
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

const authorityCurrent=async(s:Pick<Internal,'source'|'basis'|'grant'|'ready'|'current'>)=>
 !!live(s)&&await s.current()===true&&!!live(s);

/** Compile the whole union and each *complete* already-proved executor
 * graph. Neither child receives a slice, forged plan or weakened matcher.
 * The union has private metadata only; execution must use the issued pair. */
export async function compileRecognitionScopedCompoundPlan(grant:RecognitionScopedPublicConceptGrant,ready:RecognitionScopedPublicConceptProof,
 source:RecognitionExtractionSource,basis:JsonObject,current:()=>Promise<boolean>,budget:RecognitionWorkBudget):Promise<ScopedCompoundPlanProof|null>{
 const scope={grant,ready,source,basis,current},w=live(scope);
 if(!w||!coherent(w,source,basis,grant,ready)||!await authorityCurrent(scope))return null;
 const receipt=readRecognitionScopedPublicConceptOfflineReceipt(ready,grant,source,basis);
 if(w.glossaryOffer.route==='interpret'?!receipt||receipt.status!=='settled_verified'||receipt.reservations!==1||receipt.dispatches!==1||
    !frameMatches(receipt.parent,source.frame)||receipt.partitionDigest!==grant.partitionDigest||!digest(receipt.digest):receipt!==null)return null;
 const interpretationReceiptDigest=receipt?.digest??null;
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
  const plan:ScopedCompoundPlanProof=freezeRecognitionValue({version:recognitionScopedCompoundPlanVersion,frame:source.frame,partitionDigest:grant.partitionDigest,plan:union.plan,
   outerPlanDigest:union.planDigest,registryHash:union.registryHash,
   native:describe(nativePlan,n,w.nativeExtent),glossary:describe(glossaryPlan,g,w.glossaryExtent)});
  issued.set(plan,{...scope,nativePlan,glossaryPlan,glossaryPorts,union,interpretationReceiptDigest});
  return plan;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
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
const exactIds=(values:readonly string[])=>values.length<=1000&&values.every(x=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(x))&&
 same(values,[...new Set(values)].sort());

/** One authenticated whole-plan claim. Each child then uses the existing
 * C09 adapter and its own complete seal. Failure to obtain either actual
 * result or recheck the native manifest rejects the entire publication. */
export async function executeRecognitionScopedCompoundPlan(plan:ScopedCompoundPlanProof,context:Context,
 claimOuter:(plan:ScopedCompoundPlanProof)=>Promise<boolean>,budget:RecognitionWorkBudget):Promise<ScopedCompoundResultProof|null>{
 const s=issued.get(plan),w=s&&live(s);
 if(!s||!w||used.has(plan)||!context.readExactLedgerCalendar||
    recognitionDigest(context.basis)!==plan.frame.basisDigest)return null;
 used.add(plan); // before any await, including the outer claim
 if(!await authorityCurrent(s)||await claimOuter(plan)!==true||!await authorityCurrent(s))return null;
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
  return fresh&&await authorityCurrent(s)?fresh:null;
 };
 const lineage=await refresh(budget);
 if(!lineage||!lineage.statements.length||!lineage.transactions.length||!exactIds(lineage.statements)||!exactIds(lineage.transactions)||
    !digest(lineage.manifestDigest)||!digest(lineage.contributorDigest)||!same(p.dependencyDigest,recognitionDigest(lineage.transactions))||
    !await authorityCurrent(s))return null;
 const evidence={version:recognitionScopedCompoundResultVersion,frame:plan.frame,partitionDigest:plan.partitionDigest,
  outerPlanDigest:s.union.planDigest,registryHash:plan.registryHash,interpretationReceiptDigest:s.interpretationReceiptDigest,
  native:{nodeId:plan.native.nodeId,planDigest:nativePlan.planDigest,receiptDigest:recognitionDigest(n),metric,period:{start:period.start,end:period.end},
   totalMinor:metadata.analysis.sum,count:metadata.analysis.count,windowDigest:lineage.manifestDigest,contributorDigest:lineage.contributorDigest,
   transactions:lineage.transactions,statementFiles:lineage.statements},
  glossary:{nodeId:plan.glossary.nodeId,planDigest:glossaryPlan.planDigest,sourceDigest:glossaryPlan.sourceDigest,
   receiptDigest:recognitionDigest(out),concept:g.term,definition:text,definitionDigest:g.definitionDigest,route:w.glossaryOffer.route}} as const;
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
