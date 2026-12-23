import {isDeepStrictEqual as same} from 'node:util';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
import {coordinateRecognitionTurn,isIssuedRecognitionStaged} from './analyzer-recognition-turn.ts';
import type {RecognitionCoordinatorPorts} from './analyzer-recognition-turn.ts';
import type {recognitionLedgerExecutionPorts} from './analyzer-recognition-ledger-execution.ts';
import type {SealedRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {recognitionExecutionKey} from './analyzer-recognition-catalogue.ts';
import {HttpError} from './types.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';

/** Shared C10 coordinator for exactly one source-proved, allowlisted ledger root.
 * Passed only by the explicit in-process fixture adapters. It cannot fall
 * back, dispatch a model, connect another node or materialize a Ref. */
export async function publishRecognitionSingleLedger(context:NextRecognitionPublicationContext,deadline:number,
 source:RecognitionExtractionSource,node:VerifiedRecognitionNode,live:()=>boolean,
 ledger:Pick<ReturnType<typeof recognitionLedgerExecutionPorts>,
  'invoke'|'verifyResult'|'verifyOutput'|'readVerifiedRootLineages'>,project:(stage:Parameters<NextRecognitionPublicationContext['commit']>[0])=>Answer|null,
 before?:()=>Promise<void>){
 const owner=node.subject==='report'&&node.action==='compute'&&node.operation==='sum'?'ledger':
  node.subject==='report'&&node.action==='read'&&node.operation==='category_children'?'ledger_source:category_children':
  node.subject==='report'&&node.action==='read'&&node.operation==='category_origin'?'ledger_source:category_origin':
  node.subject==='report'&&node.action==='read'&&node.operation==='operation_dates'?'ledger_source:operation_dates':
  node.subject==='report'&&node.action==='read'&&node.operation==='refund_origin'?'ledger_source:refund_origin':null;
 if(!owner)throw new HttpError(409,'AI_STATE_CHANGED');
 return publishRoot(context,deadline,source,node,live,owner,ledger,project,async(plan,answer)=>
  answer.mode==='unavailable'?{transactions:[],statements:[]}:(await ledger.readVerifiedRootLineages(plan,[node.id]))?.get(node.id),before);
}
/** Same coordinator/ticket/C10 invariants as a single ledger read; a frozen
 * display-only statistic supplies no financial dependencies or scalar Ref. */
export async function publishRecognitionMarketRoot(context:NextRecognitionPublicationContext,deadline:number,
 b:NonNullable<ReturnType<typeof import('./analyzer-recognition-market-display.ts')['bindRecognitionMarketDisplay']>>,
 live:()=>boolean,execution:ReturnType<typeof import('./analyzer-recognition-market-display.ts')['recognitionMarketDisplayPorts']>,
 project:(s:Parameters<NextRecognitionPublicationContext['commit']>[0])=>Answer|null){
 const {verifyRecognitionMarketNode}=await import('./analyzer-recognition-market-display.ts');
 return publishRoot(context,deadline,b.source,b.node,live,b.request.kind,execution,project,async()=>({transactions:[],statements:[]}),
  undefined,(n,d,f)=>verifyRecognitionMarketNode(b,n,d,f));
}
async function publishRoot(context:NextRecognitionPublicationContext,deadline:number,
 source:RecognitionExtractionSource,node:VerifiedRecognitionNode,live:()=>boolean,owner:string,
 ledger:Pick<ReturnType<typeof recognitionLedgerExecutionPorts>,'invoke'|'verifyResult'|'verifyOutput'>,
 project:(s:Parameters<NextRecognitionPublicationContext['commit']>[0])=>Answer|null,
 readDeps:(p:SealedRecognitionPlan,a:Answer)=>Promise<Readonly<{transactions:readonly string[];statements:readonly string[]}>|undefined|null>,
 before?:()=>Promise<void>,extra?:(n:VerifiedRecognitionNode,d:import('./analyzer-recognition-plan.ts').RecognitionExecution,
  f:{requestId:string;sourceDigest:string;basisDigest:string})=>boolean){
 const ticket=Object.freeze({});
 const refused=async():Promise<never>=>{throw new TypeError('RECOGNITION_SINGLE_LEDGER_UNAVAILABLE');};
 const current=async()=>{try{return live()&&performance.now()<deadline&&await context.within(async()=>true);}catch{return false;}};
 let claimed=false,plan:SealedRecognitionPlan|undefined;
 const ports:RecognitionCoordinatorPorts<object>={
  now:()=>performance.now(),
  authorize:async(f,t)=>source.frame.requestId===f.requestId&&source.frame.sourceDigest===f.sourceDigest&&
   source.frame.basisDigest===f.basisDigest&&(t===undefined||t===ticket)&&await current(),
  async claim(){if(claimed||!await current())return {state:'blocked'};claimed=true;return {state:'claimed',ticket};},
  async extract(_s,f,b){
   const read=await context.readRecognitionExtraction(b);
   if(read.status!=='issued'||read.source!==source||!live())return refused();
   return {sourceDigest:f.sourceDigest,basisDigest:f.basisDigest,evidence:{authority:'issued'}};
  },
  async bind(r){return {...r,partition:'exact_partition',branches:[{id:node.id,nodes:[node],
   facts:{origin:'local',access:'allowed',proof:'true',sourceIntact:true,modelPermitted:false,budgetAvailable:false,
    proofPossible:true,schemaOK:true,catalogComplete:true,representable:'true',action:node.action}}]};},
  resolve:refused,project:refused,countTokens:refused,dispatch:refused,sourceCase:()=>null,
  verifyCandidate:refused,resolveData:refused,resolveViewsAndCommands:refused,
  async graph(o){if(o.length!==1||o[0]?.status!=='semantic_ready'||o[0].id!==node.id||!same(o[0].nodes,[node])||!live())return refused();
   return {nodes:[node],bindings:[]};},
  planProof:{current,verifyBinding:async()=>false,verifyNode:async(n,d,f)=>live()&&same(n,node)&&(!extra||extra(n,d,f))&&d.owner===owner&&d.key===recognitionExecutionKey(node)&&
   f.requestId===source.frame.requestId&&f.sourceDigest===source.frame.sourceDigest&&f.basisDigest===source.frame.basisDigest},
  execution:t=>({
   current,async claimExecution(p){if(t!==ticket||plan||!await current()||!same(p.nodes,[node])||p.bindings.length||!same(p.visibleRoots,[node.id]))return false;
    plan=p;return true;},verifyResultBinding:async()=>false,materialize:refused,
   validateMaterialized:async(s,d,links,p)=>live()&&plan===p&&p.plan.steps.length===1&&same(p.plan.steps[0],s)&&s.id===node.id&&d.owner===owner&&
    d.key===recognitionExecutionKey(node)&&!links.length,
   invoke:ledger.invoke,verifyResult:ledger.verifyResult,verifyOutput:ledger.verifyOutput,verifyIndependentOutput:async()=>false,classifyError:async()=>'global',
  }),
  async commit(t,s,again){
   if(t!==ticket||!plan||s.planDigest!==plan.planDigest||!isIssuedRecognitionStaged(s,source.frame)||!await again())return false;
   const answer=project(s);if(!answer)return false;
   const deps=await readDeps(plan,answer);if(!deps)return false;
   await before?.();if(!await again())return false;
   return context.commit(s,answer,[...deps.transactions],deadline,[...deps.statements]);
  },async release(){},
 };
 const r=await coordinateRecognitionTurn({requestId:source.frame.requestId,original:context.environment.question,basis:context.basis,deadline,
  tailMs:1000,certificate:null,deploymentScope:'test',primaryProfileId:'no-model',maxOutputTokens:1},ports);
 if(r.status!=='committed')throw new HttpError(409,'AI_STATE_CHANGED');
}
