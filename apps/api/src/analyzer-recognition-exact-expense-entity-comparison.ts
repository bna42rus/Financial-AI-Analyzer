import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import {createOperationSelector,operationPartMatches,type OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {withOperationsDatasetGraph} from './operations.ts';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan,type RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import {proveRecognitionExactExpenseEntityComparisonSource,readRecognitionExactExpenseEntityComparisonSource} from './analyzer-recognition-exact-expense-entity-comparison-source.ts';
import {recognitionExpenseCategoryLineage} from './analyzer-recognition-expense-category-lineage.ts';
import {expenseEntityComparisonProjection,renderExpenseEntityComparison} from './analyzer-recognition-expense-entity-comparison-display.ts';
import {compileRecognitionPlan,recognitionStepDescriptor,type SealedRecognitionPlan,type VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {ExpenseEntityRole} from './analyzer-recognition-expense-entity-comparison-display.ts';

type Snapshot=Parameters<Parameters<typeof withOperationsDatasetGraph>[2]>;
type Dataset=Snapshot[0];
type Selector=Readonly<{id:string;name:string}>;
type Window=Readonly<{from:string;through:string}>;
type Manifest=Readonly<{from:string;through:string;digest:string;fileIds:readonly string[]}>;
type ExactWindow=(db:PoolClient,range:Window,dataset:Dataset,account?:string)=>Promise<Readonly<{assessment:{status:string};manifest:Manifest}>|null>;
type Receipt=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Scope=Readonly<{role:ExpenseEntityRole;period:{start:string;end:string};operands:readonly [Selector,Selector]}>;
type Terminal=Readonly<{operationId:string;partId:string;componentId:string|null;allocationId:string|null;minor:string}>;
export type ExpenseEntityComparisonRootPin=Readonly<{rootId:string;selectorDigest:string;manifestDigest:string;terminalDigest:string;
 transactionsDigest:string;statementFilesDigest:string}>;
export type ExpenseEntityComparisonPins=Readonly<{planDigest:string;partitionDigest:string;role:ExpenseEntityRole;window:Window;
 roots:[ExpenseEntityComparisonRootPin,ExpenseEntityComparisonRootPin]}>;
const roots=['ledger-expense-entity-first','ledger-expense-entity-second'] as const;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const digest=/^[a-f0-9]{64}$(?![\s\S])/u;
const cap=1000,day=86_400_000;
const sortedUnique=(values:readonly string[])=>[...new Set(values)].sort();
const inRange=(when:string,range:Window)=>when>=range.from&&when<=range.through;
const terminalKey=(t:Terminal)=>t.operationId+'/'+t.partId;
const currentNames=(dataset:Dataset,scope:Scope)=>scope.operands.every(({id,name})=>uuid.test(id)&&
 (scope.role==='account'?dataset.state.accounts.some(a=>a.id===id&&!a.mergedIntoId&&a.analyticsEnabled&&a.name===name):
  dataset.state.categories.some(c=>c.id===id&&c.name===name&&c.parentId===null&&!c.hidden&&c.role==='expense')));
function exactMonth(period:Scope['period'],now:Date,timezone:string):Window|null{
 if(!Number.isFinite(+now)||!/^\d{4}-\d{2}-01$/u.test(period.start)||!/^\d{4}-\d{2}-01$/u.test(period.end)||
   period.start<'0001-01-01'||period.end>profileCalendar(now,timezone).currentDate)return null;
 const month=new Date(period.start);
 if(!Number.isFinite(+month)||month.toISOString().slice(0,10)!==period.start)return null;
 month.setUTCMonth(month.getUTCMonth()+1);
 return month.toISOString().slice(0,10)===period.end?{from:period.start,through:new Date(+month-day).toISOString().slice(0,10)}:null;
}
function nativeNodes(scope:Scope):readonly [VerifiedRecognitionNode,VerifiedRecognitionNode]{
 const node=(i:0|1):VerifiedRecognitionNode=>({id:roots[i],action:'compute',subject:'report',operation:'sum',visible:true,proof:'true',
  parameters:{'analysis.metric':'expenses'},requestedOutputs:[recognitionResultKey],
  conditions:{rows:{and:[{field:'period',op:'eq',value:scope.period},{field:scope.role,op:'eq',value:scope.operands[i].id}]}}});
 return [node(0),node(1)];
}

/**
 * Use the main native financial engine for the numeric result. A separate
 * bounded traversal of the same selected metric terminals proves amounts and
 * role membership without trusting the render or the shape of the query.
 */
async function readRoot(db:PoolClient,ownerId:string,generation:string,revision:string,now:Date,timezone:string,
 dataset:Dataset,graph:Snapshot[1],scope:Scope,operand:Selector,range:Window,coverage:ExactWindow,
 live:()=>boolean,budget:RecognitionWorkBudget){
 const {role}=scope,account=role==='account'?operand.id:undefined;
 const selection:OperationsFilter={...range,...(account?{accountIds:[account]}:{categoryIds:[operand.id]})};
 const query=readCapability.parse({name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',filter:selection});
 const window=await coverage(db,range,dataset,account);
 if(!live()||window?.assessment.status!=='reconciled'||window.manifest.from!==range.from||window.manifest.through!==range.through||
  !digest.test(window.manifest.digest)||!window.manifest.fileIds.length||window.manifest.fileIds.length>cap||
  window.manifest.fileIds.some(id=>!uuid.test(id))||new Set(window.manifest.fileIds).size!==window.manifest.fileIds.length)return null;
 const select=createOperationSelector(dataset.operations,dataset.state);
 for(const op of select(selection)){
  budget.tick(op.parts.length+1);
  if(op.parts.some(p=>p.role==='unresolved'&&operationPartMatches(p,op,selection)))return null;
 }
 const scoped={...selection,metric:'expenses' as const},selected=select(scoped),terminals:Terminal[]=[];
 const earliest=Date.parse(range.from)-day,latest=Date.parse(range.through)+2*day;
 const byId=new Map<string,Dataset['operations'][number]>();
 for(const op of dataset.operations){
  budget.tick();
  if(byId.has(op.id))return null;
  byId.set(op.id,op);
  if(account&&op.accountId!==account||op.date.precision!=='instant')continue;
  const at=new Date(op.date.instant);
  if(+at<earliest||+at>=latest)continue;
  if(!Number.isFinite(+at)||op.date.sourceOffsetMinutes==null||
    inRange(operationDay(op.date),range)!==inRange(profileCalendar(at,timezone).currentDate,range))return null;
 }
 let sum=0n;
 const seen=new Set<string>(),contributing=new Set<string>();
 for(const op of selected){
  budget.tick(op.parts.length+1);
  if(!uuid.test(op.id)||!inRange(operationDay(op.date),range)||account&&op.accountId!==account)return null;
  for(const part of op.parts){
   if(!operationPartMatches(part,op,scoped))continue;
   if(role==='category'&&part.categoryId!==operand.id)return null;
   const terminal={operationId:op.id,partId:part.id,componentId:part.componentId,allocationId:part.allocationId,
    minor:String(metricAmount('expenses',part,op))};
   const key=terminalKey(terminal);
   if(seen.has(key)||terminals.length>=4000)return null;
   seen.add(key);terminals.push(terminal);contributing.add(op.id);sum+=BigInt(terminal.minor);
  }
 }
 budget.tick(terminals.length*Math.max(1,Math.ceil(Math.log2(terminals.length))));
 terminals.sort((a,b)=>{const aId=terminalKey(a),bId=terminalKey(b);return aId<bId?-1:aId>bId?1:0;});
 const transactions=terminals.length?recognitionExpenseCategoryLineage([...contributing].sort(),terminals,graph.links,dataset.state.links,budget):[];
 if(!transactions||transactions.length>cap)return null;
 const files=sortedUnique(window.manifest.fileIds),knownFiles=new Set(files);
 for(const id of transactions){
  const op=byId.get(id);
  budget.tick((op?.imports?.length??0)+1);
  // An allocation depending on a different account or on data outside the
  // actually certified files cannot establish an exact account amount.
  if(!op||account&&op.accountId!==account||!op.imports?.some(source=>knownFiles.has(source.fileId)))return null;
 }
 const {answer}=await calculateAnalyzerQuery(db,ownerId,query,now,{mode:'deterministic',periodFromQuestion:true,followUp:false,timezone},dataset);
 const value=sum.toString();
 if(!live()||answer.generation!==generation||answer.revision!==revision||!same(answer.query,query)||
  !answer.result||!same(answer.result.filter,query.filter)||answer.result.comparisonFilter!==null||
  !same(answer.result.totals,{expenses:value})||answer.analysis?.unit!=='money'||answer.analysis.statistic!=='sum'||
  answer.analysis.sum!==value||answer.analysis.value!==value||answer.analysis.count!==contributing.size)return null;
 return freezeRecognitionValue({value,terminals,transactions,files,manifestDigest:window.manifest.digest});
}

/** Separate registered native sum roots; neither can accept a dependency or
 * manufacture a reference. Covers both operands or publishes neither. */
export async function readExactExpenseEntityComparison(db:PoolClient,source:RecognitionExtractionSource,basis:JsonObject,
 coverage:ExactWindow,budget:RecognitionWorkBudget){
 const {ownerId,generation,dataRevision,timezone,asOf}=basis;
 if(typeof ownerId!=='string'||typeof generation!=='string'||typeof dataRevision!=='string'||
  typeof timezone!=='string'||typeof asOf!=='string')return null;
 try{
  const candidate=proveRecognitionExactExpenseEntityComparisonSource(source,basis,budget);
  const now=new Date(asOf),scope=candidate?.selector,range=scope&&exactMonth(scope.period,now,timezone);
  if(!candidate||!scope||!range||scope.metric!=='expenses'||scope.operands[0].id===scope.operands[1].id)return null;
  const live=()=>readRecognitionExactExpenseEntityComparisonSource(candidate,source,basis,budget)===candidate;
  return await withOperationsDatasetGraph(db,ownerId,async (dataset,graph)=>{
   if(dataset.state.generation!==generation||dataset.state.revision!==dataRevision||dataset.operations.length>10_000||
     !currentNames(dataset,scope)||!live())return null;
   const nodes=nativeNodes(scope),frame=source.frame,key=recognitionExecutionKey(nodes[0]);
   const {envelope}=await compileRecognitionPlan({...frame,basis,nodes,bindings:[]},{current:async()=>live(),verifyBinding:async()=>false,
    verifyNode:async(node,descriptor,f)=>descriptor.owner==='ledger'&&descriptor.key===key&&nodes.some(n=>same(n,node))&&
      f.basisDigest===frame.basisDigest&&f.sourceDigest===frame.sourceDigest&&f.requestId===frame.requestId&&live()},budget);
   if(!envelope||!same(envelope.visibleRoots,roots)||envelope.bindings.length||envelope.blocked.length||envelope.pruned.length||
     envelope.plan.steps.length!==2||!live())return null;
   let claimed=false;
   const issued=new Map<string,{receipt:Receipt;native:Awaited<ReturnType<typeof readRoot>>;pin:ExpenseEntityComparisonRootPin|null}>();
   // Same complete unfiltered month is needed for either category; load
   // that genuine proof once. Named accounts must each certify their own.
   let categoryWindow:ReturnType<ExactWindow>|undefined;
   const certified:ExactWindow=(connection,window,owned,account)=>account?
    coverage(connection,window,owned,account):(categoryWindow??=coverage(connection,window,owned));
   const planned=(step:JsonObject,descriptor:Parameters<RecognitionPlanPorts['invoke']>[1],plan:SealedRecognitionPlan)=>
    claimed&&plan===envelope&&descriptor.key===key&&
    plan.plan.steps.some(s=>same(s,step)&&recognitionStepDescriptor(plan,s)===descriptor)&&live();
   const ports:RecognitionPlanPorts={
    current:async(plan)=>plan===envelope&&live(),
    claimExecution:async(plan)=>{if(claimed||plan!==envelope||!live())return false;claimed=true;return true;},
    verifyResultBinding:async()=>false,
    materialize:async()=>{throw new TypeError('OWNED_EXPENSE_ENTITY_COMPARISON_HAS_NO_REF');},
    validateMaterialized:async(step,descriptor,links,plan)=>links.length===0&&planned(step,descriptor,plan),
    async invoke(step,descriptor,links,plan){
     const n=step.id===roots[0]?0:step.id===roots[1]?1:null;
     if(n===null||links.length||!planned(step,descriptor,plan)||issued.has(roots[n]))throw new TypeError('EXPENSE_ENTITY_ROOT_MISMATCH');
     const rootId=roots[n],operand=scope.operands[n];
     const native=await readRoot(db,ownerId,generation,dataRevision,now,timezone,dataset,graph,scope,operand,range,certified,live,budget);
     const book={stepId:rootId,executionKey:key,basisDigest:frame.basisDigest};
     const pin=native?{rootId,selectorDigest:recognitionDigest(nodes[n].conditions!.rows!),manifestDigest:native.manifestDigest,
      terminalDigest:recognitionDigest(native.terminals),transactionsDigest:recognitionDigest(native.transactions),
      statementFilesDigest:recognitionDigest(native.files)}:null;
     const receipt:Receipt=native&&pin?{...book,status:'ok',outputs:{[recognitionResultKey]:{
      quality:'exact',type:'display_result',role:'display',value:{amountMinor:native.value},referenceEligible:false,
      provenance:{owner:'ledger',flow:'owned_expense_entity_period_sum',metric:'expenses',unit:'RUB',period:scope.period,
       planDigest:plan.planDigest,...pin}}}}:{...book,status:'unavailable',outputs:{
       [recognitionResultKey]:{quality:'unavailable',reason:'owned_expense_entity_scope_unproved'}}};
     issued.set(rootId,{receipt:freezeRecognitionValue(receipt),native,pin});return receipt;
    },
    verifyResult:async(result,step,descriptor,plan)=>planned(step,descriptor,plan)&&same(result,issued.get(result.stepId)?.receipt),
    verifyOutput:async(fact,descriptor,result,operation,plan)=>plan===envelope&&operation.key===key&&live()&&
     descriptor.key===recognitionResultKey&&same(fact,issued.get(result.stepId)?.receipt.outputs[recognitionResultKey]),
    verifyIndependentOutput:async()=>false,classifyError:async()=> 'global',
   };
   const completed=await executeRecognitionPlan(envelope,ports,budget),a=issued.get(roots[0]),b=issued.get(roots[1]);
   if(completed.status!=='ok'||!same(completed.metrics,{invocations:2,materializations:0})||!a?.native||!a.pin||!b?.native||!b.pin||!live())return null;
   const first=new Set(a.native.terminals.map(terminalKey));
   // A split operation may legitimately supply different parts to each
   // category; it cannot supply the same terminal contribution twice.
   if(b.native.terminals.some(row=>first.has(terminalKey(row))))return null;
   const transactions=sortedUnique([...a.native.transactions,...b.native.transactions]),statementFiles=sortedUnique([...a.native.files,...b.native.files]);
   if(transactions.length>cap||statementFiles.length>cap||!statementFiles.length)return null;
   const projection=expenseEntityComparisonProjection(scope.role,range,scope.result,
    {label:scope.operands[0].name,amountMinor:a.native.value},{label:scope.operands[1].name,amountMinor:b.native.value});
   if(!projection)return null;
   const pins:ExpenseEntityComparisonPins={planDigest:envelope.planDigest,partitionDigest:candidate.partitionDigest,role:scope.role,
    window:range,roots:[a.pin,b.pin]};
   return freezeRecognitionValue({projection,text:renderExpenseEntityComparison(projection),pins,transactions,statementFiles});
  });
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
