import {applicationOperationListProfile} from './analyzer-recognition-read-contract.ts';
import {recognitionApplicationVersion} from './analyzer-recognition-deterministic-runtime.ts';
import {isDeepStrictEqual as same} from 'node:util';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {bindRecognitionExplicitOperationList,classifyRecognitionLedgerOutputChoiceReply,isRecognitionLedgerOutputChoiceSelector,recognitionLedgerOutputChoiceVersion} from './analyzer-recognition-ledger-output-choice-c06.ts';
import {recognitionLedgerOutputChoiceAccountsDigest,recognitionLedgerOutputChoiceAnswer,recognitionLedgerOutputChoiceNode,recognitionOperationListKey,
 recognitionOperationListLocator,recognitionOperationListUnavailable,readRecognitionOperationList} from './analyzer-recognition-ledger-operation-list.ts';
import {recognitionLedgerExecutionPorts} from './analyzer-recognition-ledger-execution.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {isIssuedRecognitionOwnedChoice,type RecognitionCompletedLedgerOutputChoice,type RecognitionStandaloneLedgerRows} from './analyzer-recognition-owned-choice.ts';
import {coordinateRecognitionTurn,type RecognitionCoordinatorPorts} from './analyzer-recognition-turn.ts';
import type {RecognitionHttpStageObservation} from './analyzer-recognition-engine.ts';
import {recognitionStepDescriptor,type SealedRecognitionPlan} from './analyzer-recognition-plan.ts';
import type {RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {ledgerMerchantRegroupSource} from './analyzer-recognition-ledger-regroup.ts';
import {decodeRecognitionSemantic} from './analyzer-recognition-wire.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
import {recognitionCoordinatedLedgerChoice} from './analyzer-recognition-read-contract.ts';
import {HttpError} from './types.ts';

type Receipt=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Dependencies=Readonly<{transactions:readonly string[];statements:readonly string[]}>;
const incompatible=()=>{throw new HttpError(409,'AI_STATE_CHANGED');};
const denied=async()=>incompatible();
const hash=/^[a-f0-9]{64}$(?![\s\S])/u;
const anchor=(v:unknown):string|null=>{
 if(!v||typeof v!=='object')return null;
 const field=Object.getOwnPropertyDescriptor(v,'accountsDigest')?.value;
 return typeof field==='string'&&hash.test(field)?field:null;
};

/** No alternate executable Plan or storage route. A C06 reply and a fresh
 * source-proved read carry different issued grants, but share the existing
 * coordinator, compiler, exact row executor and C10 publication policy. */
export async function executeRecognitionLedgerOutputChoiceHttp(context:NextRecognitionPublicationContext,
 grant:RecognitionCompletedLedgerOutputChoice|RecognitionStandaloneLedgerRows,deadline:number,beforePublication?:()=>Promise<void>,
 observeStages?:(stage:RecognitionHttpStageObservation)=>void){
 const {source,selector,selection}=grant,{basis}=context;
 const standalone=grant.kind==='standalone_ledger_rows';
 const draft=standalone?grant.draft:grant.parent.draft;
 const coordinated=grant.version===recognitionCoordinatedLedgerChoice;
 const accountsDigest=(draft.version===recognitionLedgerOutputChoiceVersion||draft.version===recognitionCoordinatedLedgerChoice)&&
  draft.version===grant.version?anchor(draft):null;
 const live=()=>(grant.version===recognitionLedgerOutputChoiceVersion||coordinated&&selection!=='merchant_groups')&&isIssuedRecognitionOwnedChoice(grant)&&
  (!standalone||selection==='rows'&&basis.ownedChoiceStandalone===true&&basis.checkpointHead===null&&basis.checkpointMac===null&&
    !Object.hasOwn(basis,'ownedChoiceTargetDigest')&&same(draft.frame,source.frame))&&
  isIssuedRecognitionExtractionSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&performance.now()<deadline;
 if(!live()||!accountsDigest||!isRecognitionLedgerOutputChoiceSelector(selector)||(selection!=='rows'&&selection!=='total'&&selection!=='merchant_groups'))return incompatible();
 const {requestId,sourceDigest,basisDigest}=source.frame;
 const proofFrame=(f:{requestId:string;sourceDigest:string;basisDigest:string})=>
  f.requestId===requestId&&f.sourceDigest===sourceDigest&&f.basisDigest===basisDigest;
 const node=freezeRecognitionValue(recognitionLedgerOutputChoiceNode(selector,selection));
 const ownKey=recognitionExecutionKey(node),total=selection!=='rows'?recognitionLedgerExecutionPorts(context):undefined;
 const ticket=Object.freeze({});
 let claimed=false,active:SealedRecognitionPlan|undefined;
 type SemanticStage=Extract<RecognitionHttpStageObservation,{stage:'verified_local_semantic'}>;
 let merchantProof:SemanticStage|undefined;
 let rowProof:Readonly<{plan:SealedRecognitionPlan;receipt:Receipt;dependencies:Dependencies}>|undefined;
 const current=async()=>{
  if(!live())return false;
  try{return await context.within(async()=>live());}catch{return false;}
 };
 const accountsCurrent=async()=>{
  if(typeof basis.ownerId!=='string')return false;
  return await context.within(db=>recognitionLedgerOutputChoiceAccountsDigest(db,basis.ownerId as string,basis))===accountsDigest;
 };
 const rowInvoke:RecognitionPlanPorts['invoke']=async (step,descriptor,sources,plan,budget)=>{
  const sealed=plan.plan.steps[0];
  if(!live()||selection!=='rows'||plan!==active||rowProof||plan.bindings.length||sources.length||plan.plan.steps.length!==1||
   !sealed||!same(step,sealed)||descriptor.key!==recognitionOperationListKey||descriptor.owner!=='ledger'||
   recognitionStepDescriptor(plan,sealed)!==descriptor||!same(plan.nodes,[node])||
   !same(plan.plan.outputs,[{ref:node.id,output:recognitionResultKey}]))return incompatible();
  const rows=await readRecognitionOperationList(context,selector,accountsDigest,live,budget);
  if(!live())return incompatible();
  const receipt:Receipt=freezeRecognitionValue({stepId:node.id,executionKey:descriptor.key,basisDigest,status:rows?'ok':'unavailable',
   outputs:{[recognitionResultKey]:rows?{
    quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:rows.display as unknown as JsonObject,
    provenance:{owner:'ledger',flow:'operation_contributions',source:'workspace_ledger',scope:'known_workspace_accounts',unit:'RUB',
     locator:recognitionOperationListLocator,metric:selector.metric,period:selector.period,basisDigest,planDigest:plan.planDigest,
     registryHash:plan.registryHash,stepId:node.id,queryDigest:rows.queryDigest,inputDigest:recognitionDigest(step),
     accessRevision:basis.accessRevision!,dataRevision:basis.dataRevision!,accountsDigest,populationDigest:rows.populationDigest,
     dependencyDigest:recognitionDigest(rows.transactions),fileDigest:recognitionDigest(rows.statementFiles),coverageManifestDigest:rows.manifestDigest},
   }:{quality:'unavailable',reason:recognitionOperationListUnavailable}}});
  rowProof={plan,receipt,dependencies:rows?{transactions:rows.transactions,statements:rows.statementFiles}:{transactions:[],statements:[]}};
  return receipt;
 };
 const rowVerify:RecognitionPlanPorts['verifyOutput']=async(fact,out,result,descriptor,plan)=>
  live()&&plan===active&&rowProof?.plan===plan&&same(rowProof.receipt,result)&&descriptor.key===recognitionOperationListKey&&
  out.key===recognitionResultKey&&fact===result.outputs[recognitionResultKey]&&fact.quality==='exact'&&!fact.referenceEligible;
 const ports:RecognitionCoordinatorPorts<object>={
  now:()=>performance.now(),authorize:async (frame,t)=>proofFrame(frame)&&(t===undefined||t===ticket)&&await current(),
  claim:async frame=>{
   if(claimed||!proofFrame(frame)||!await current())return {state:'blocked'};
   claimed=true;return {state:'claimed',ticket};
  },
  extract:async (original,frame,budget)=>{
   const extracted=await context.readRecognitionExtraction(budget);
   if(!live()||!proofFrame(frame)||original!==source.evidence.text||extracted.status!=='issued'||extracted.source!==source)return incompatible();
   return {sourceDigest,basisDigest,evidence:{ownedLedgerChoice:true}};
  },
  bind:async (_s,frame,budget)=>{
   if(!live()||!proofFrame(frame))return incompatible();
   if(standalone){
    const proof=bindRecognitionExplicitOperationList(source,basis,budget);
    if(!proof||proof.claimsDigest!==grant.draft.claimsDigest||!same(proof.selector,selector)||!same(grant.draft.selector,selector))return incompatible();
   }else if(classifyRecognitionLedgerOutputChoiceReply(source,basis,budget)!==selection)return incompatible();
   if(selection==='merchant_groups'){
    const parsed=ledgerMerchantRegroupSource(source.evidence.text);
    if(!parsed||parsed.target||standalone)return incompatible();
    // Decode at the real binding stage. The only physical modification is
    // the grouping named in this reply; period/metric come from the rebuilt
    // signed opening and cannot change in the Semantic or in its C09 node.
    const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{id:node.id,action:node.action,subject:node.subject,
     operation:node.operation,parameters:node.parameters,conditions:node.conditions}]}));
    const task=semantic.tasks[0]!,common={branch:node.id,owner:'ledger',polarity:'positive' as const,scope:'known_workspace_accounts',unit:null};
    const grouping={...common,kind:'parameter' as const,path:['parameters','analysis.grouping'],role:'partition_by_merchant',normalized:'merchant'};
    const obligations=[{id:'merchant-only',atom:grouping,...parsed.dimension}];
    const authorized=[
     {occurrence:'unchanged-period',kind:'authorized_context' as const,atom:{...common,kind:'condition' as const,path:['conditions','rows'],
      role:'unchanged_period',normalized:{field:'period',op:'eq',value:grant.parent.draft.version===recognitionLedgerOutputChoiceVersion?grant.parent.draft.selector.period:null}}},
     {occurrence:'unchanged-metric',kind:'authorized_context' as const,atom:{...common,kind:'parameter' as const,path:['parameters','analysis.metric'],
      role:'unchanged_metric',normalized:grant.parent.draft.version===recognitionLedgerOutputChoiceVersion?grant.parent.draft.selector.metric:null}}];
    if(compareRecognitionCoverage({original:source.evidence.text,obligations,origins:authorized,claims:[
     {occurrence:'merchant-only',atom:{...grouping,normalized:(task.parameters as JsonObject)['analysis.grouping']!},sourceObligations:['merchant-only']},
     {occurrence:'unchanged-period',atom:{...authorized[0]!.atom,normalized:(task.conditions as JsonObject).rows!}},
     {occurrence:'unchanged-metric',atom:{...authorized[1]!.atom,normalized:(task.parameters as JsonObject)['analysis.metric']!}}],
     issues:[],hard:{schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
      presentation:'pass',effects:'pass'},grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')
      return incompatible();
    const sourceProof={expectedTask:task,obligations,node};
    merchantProof={stage:'verified_local_semantic',mode:'owned_merchant_groups',requestId,sourceDigest,basisDigest,
     semantic,sourceProof,sourceProofs:[sourceProof]};
    observeStages?.(merchantProof);
   }
   return {sourceDigest,basisDigest,partition:'exact_partition',branches:[{id:node.id,nodes:[node],facts:{origin:'local',access:'allowed',proof:'true',
    sourceIntact:true,proofPossible:true,schemaOK:true,catalogComplete:true,representable:'true',action:node.action,modelPermitted:false,effect:false}}]};
  },
  resolve:denied,project:denied,countTokens:denied,dispatch:denied,sourceCase:()=>null,verifyCandidate:denied,
  resolveData:denied,resolveViewsAndCommands:denied,
  graph:async outcomes=>{
   if(!live()||!same(outcomes,[{id:node.id,status:'semantic_ready',nodes:[node]}]))return incompatible();
   return {nodes:[node],bindings:[]};
  },
  planProof:{current:async frame=>proofFrame(frame)&&await current(),verifyBinding:async()=>false,
   verifyNode:async(n,d,f)=>live()&&proofFrame(f)&&d.key===ownKey&&d.owner==='ledger'&&same(n,node)},
  execution:t=>({
   current,claimExecution:async plan=>{
    if(t!==ticket||active||!proofFrame(plan)||!same(plan.nodes,[node])||!await current()||!await accountsCurrent())return false;
    active=plan;
    if(merchantProof&&observeStages){
     const {registryHash,plan:p,planDigest,nodes,bindings,visibleRoots,blocked,pruned}=plan;
     observeStages({stage:'compiled_plan',requestId,sourceDigest,basisDigest,registryHash,plan:p,planDigest,nodes,bindings,visibleRoots,
      blocked,pruned,sourceProof:merchantProof.sourceProof,sourceProofs:merchantProof.sourceProofs});
    }
    return true;
   },
   validateMaterialized:async (step,d,sources,plan)=>live()&&plan===active&&d.key===ownKey&&d.owner==='ledger'&&
    !sources.length&&same(step,plan.plan.steps[0]),
   verifyResultBinding:async()=>false,materialize:denied,invoke:total?.invoke??rowInvoke,
   verifyResult:total?.verifyResult??(async (result,step,d,plan)=>live()&&plan===active&&rowProof?.plan===plan&&
    result.executionKey===d.key&&step.id===node.id&&same(rowProof.receipt,result)),
   verifyOutput:total?.verifyOutput??rowVerify,verifyIndependentOutput:async()=>false,classifyError:async ()=>'global',
  }),
  commit:async (t,staged,stillCurrent)=>{
   const plan=active;
   if(t!==ticket||!plan||!await stillCurrent()||staged.planDigest!==plan.planDigest)return false;
   const answer=recognitionLedgerOutputChoiceAnswer(staged,selector,selection);
   // A non-exact coordinated result is never displayed. The authenticated
   // store still receives the actual issued stage to close only its no-send
   // request, otherwise that pending ID would strand the signed question.
   if(!answer)return false;
   let deps:Dependencies={transactions:[],statements:[]};
   if(staged.execution?.status==='ok'||staged.execution?.status==='partial'){
    if(total){
     const lineage=await total.readVerifiedRootLineages(plan,[node.id]),record=lineage?.get(node.id);
     if(!record)return false;deps=record;
    }else if(rowProof?.plan===plan)deps=rowProof.dependencies;
    else return false;
   }
   await beforePublication?.();
   if(!live())return false;
   return context.commit(staged,answer,deps.transactions,deadline,deps.statements);
  },
  release:async()=>{},
  ...(observeStages?{observeTrace:(trace,frame)=>observeStages({stage:'coordinator_trace',trace,...frame})}:{}),
 };
 const result=await coordinateRecognitionTurn({requestId,original:source.evidence.text,basis,certificate:null,deploymentScope:basis.applicationOperationList===applicationOperationListProfile?recognitionApplicationVersion:'test',
  primaryProfileId:'no-model',deadline,tailMs:2000,maxOutputTokens:200},ports);
 if(result.status!=='committed')return incompatible();
}
