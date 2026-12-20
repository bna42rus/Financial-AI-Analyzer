import {isDeepStrictEqual as same} from 'node:util';
import {connectedDependencies} from '../../../packages/analyzer/src/dependencies.ts';
import {createOperationSelector,operationPartMatches} from '../../../packages/finance-core/src/operations.ts';
import {metricAmount,metricMatches} from '../../../packages/finance-core/src/metrics.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {assessStatementCoverage,statementCoverage} from '../../../packages/finance-core/src/statement-coverage.ts';
import type {NextRecognitionStoreContext} from './analyzer-next-store.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {recognitionStepDescriptor,type RecognitionExecution,type SealedRecognitionPlan,type VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {inspectQuarterCoverageFact,isIssuedRecognitionQuarterCoverage,quarterCoverageId,quarterCoverageInclusive,
 quarterCoverageKey,quarterCoverageKeyForDay,quarterCoverageLocator,quarterCoverageOwner,quarterCoverageScope,
 type QuarterCoverageProof,type QuarterRow} from './analyzer-recognition-quarter-coverage.ts';
import {readStatementCoverageWithLineage} from './import-statement-coverage.ts';
import {operationsDataset} from './operations.ts';
import {recognitionCalendarBankDataset} from './analyzer-recognition-ledger-window.ts';
import {quarterScopeRows} from './analyzer-recognition-quarter-scope.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';

type Context=Pick<NextRecognitionStoreContext,'basis'|'within'|'readExactLedgerCalendar'>;
type Frame=Pick<SealedRecognitionPlan,'basisDigest'|'sourceDigest'|'requestId'>;
type Result=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Lineage=Readonly<{transactions:readonly string[];statements:readonly string[]}>;
const invalid=()=>{throw new TypeError('ANALYZER_QUARTER_COVERAGE_SCOPE_INVALID');};
const isDescriptor=(d:RecognitionExecution)=>d.key===quarterCoverageKey&&d.owner===quarterCoverageOwner&&d.adapter==='purchase_analysis';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const digest=/^[a-f0-9]{64}$(?![\s\S])/u;
const date=/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/u;
const day=86_400_000;

/** One authorized dataset and one partition across civil labels. The
 * specialized operation is display-only, so nothing else may use its amounts
 * as a financial operand. Only complete quarters request attested windows. */
export function recognitionQuarterCoveragePorts(proof:QuarterCoverageProof,source:RecognitionExtractionSource,context:Context){
 const {basis,within,readExactLedgerCalendar}=context;
 const {ownerId,generation,dataRevision,accessRevision,timezone}=basis;
 if(typeof ownerId!=='string'||typeof generation!=='string'||typeof dataRevision!=='string'||typeof accessRevision!=='string'||
  typeof timezone!=='string'||recognitionDigest(basis)!==proof.frame.basisDigest)return invalid();
 const live=(f:Frame)=>isIssuedRecognitionExtractionSource(source)&&isIssuedRecognitionQuarterCoverage(proof,source)&&
  f.requestId===proof.frame.requestId&&f.sourceDigest===proof.frame.sourceDigest&&f.basisDigest===proof.frame.basisDigest;
 const scoped=(plan:SealedRecognitionPlan)=>live(plan)&&plan.bindings.length===0&&!plan.blocked.length&&!plan.pruned.length&&
  same(plan.nodes,[proof.node])&&same(plan.visibleRoots,[quarterCoverageId])&&
  same(plan.plan.outputs,[{ref:quarterCoverageId,output:recognitionResultKey}]);
 const permits=(step:JsonObject,d:RecognitionExecution,sources:readonly unknown[],plan:SealedRecognitionPlan)=>{
  const sealed=plan.plan.steps[0];
  return scoped(plan)&&sources.length===0&&isDescriptor(d)&&!!sealed&&plan.plan.steps.length===1&&recognitionStepDescriptor(plan,sealed)===d&&
   same(step,sealed)&&same(step.inputs,{...proof.node.parameters,...quarterScopeRows(proof.recipe.scope)});
 };
 const issued=new WeakMap<SealedRecognitionPlan,{receipt:Result;lineage:Lineage}>(),invoked=new WeakSet<SealedRecognitionPlan>(),
  checked=new WeakMap<Result,SealedRecognitionPlan>(),published=new WeakSet<SealedRecognitionPlan>();
 const range=quarterCoverageInclusive(proof.period),sourcePeriod=proof.recipe.literal,{bankId,category}=proof.recipe.scope;
 const format=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'});
 const fromMs=Date.parse(proof.period.start),endMs=Date.parse(proof.period.end);
 const inside=(stamp:string)=>stamp>=proof.period.start&&stamp<proof.period.end;
 return {
  verifyNode:async(node:VerifiedRecognitionNode,d:RecognitionExecution,frame:Frame)=>live(frame)&&isDescriptor(d)&&same(node,proof.node),
  verifyBinding:async()=>false,verifyResultBinding:async()=>false,materialize:async()=>invalid(),
  validateMaterialized:async(...a:Parameters<RecognitionPlanPorts['validateMaterialized']>)=>permits(a[0],a[1],a[2],a[3]),
  async invoke(...[step,d,sources,plan,budget]:Parameters<RecognitionPlanPorts['invoke']>){
   if(!permits(step,d,sources,plan)||invoked.has(plan))return invalid();
   invoked.add(plan);
   const emit=(fact:Result['outputs'][string],transactions:readonly string[]=[],statements:readonly string[]=[])=>{
    const receipt:Result=freezeRecognitionValue({stepId:quarterCoverageId,basisDigest:plan.basisDigest,executionKey:d.key,
     status:fact.quality==='unavailable'?'unavailable':fact.quality==='exact'?'ok':'partial',outputs:{[recognitionResultKey]:fact}});
    issued.set(plan,{receipt,lineage:freezeRecognitionValue({transactions:[...transactions],statements:[...statements]})});return receipt;
   };
   const unavailable=(reason:string)=>emit({quality:'unavailable',reason});
   return within(async db=>{
    const dataset=await operationsDataset(db,ownerId);
    if(!live(plan)||dataset.state.generation!==generation||dataset.state.revision!==dataRevision)return invalid();
    budget.tick(dataset.operations.length+dataset.links.length+1);
    if(dataset.operations.length>10_000||dataset.links.length>20_000)return unavailable('ledger_quarter_work_limit');
    const scoped=bankId?recognitionCalendarBankDataset(dataset,bankId):dataset;
    const currentCategory=category&&dataset.state.categories.find(c=>c.id===category.id);
    if(!scoped||category&&(!currentCategory||currentCategory.hidden||currentCategory.parentId!==null||
      currentCategory.role!=='expense'||currentCategory.name!==category.label))return unavailable('ledger_quarter_scope_unavailable');
    for(const row of scoped.operations){
     budget.tick();
     if(row.date.precision!=='instant')continue;
     const instant=new Date(row.date.instant);
     if(+instant<fromMs-day||+instant>=endMs+day)continue;
     const local=format.format(instant),actual=operationDay(row.date);
     if(row.date.sourceOffsetMinutes==null||!date.test(local)||!date.test(actual)||
      local!==actual&&(inside(local)||inside(actual)))return unavailable('ledger_quarter_calendar_unverified');
    }
    const selection=createOperationSelector(scoped.operations,scoped.state);
    const filter={...range,metric:'expenses' as const,...(bankId?{bankId}:{}),...(category?{categoryIds:[category.id]}:{})};
    const totals=new Map<string,bigint>(),ids=new Set<string>();
    for(const row of selection(filter)){
     budget.tick(row.parts.length+1);
     if(ids.has(row.id)||!uuid.test(row.id))return unavailable('ledger_quarter_selection_unverified');
     const d=operationDay(row.date);
     if(!date.test(d)||!inside(d))return unavailable('ledger_quarter_calendar_unverified');
     const key=quarterCoverageKeyForDay(d);
     let n=0n,found=false;
     for(const part of row.parts)if(part.included&&operationPartMatches(part,row,filter)&&metricMatches('expenses',part,row)){
      found=true;n+=metricAmount('expenses',part,row);
     }
     if(found){ids.add(row.id);totals.set(key,(totals.get(key)??0n)+n);}
    }
    const transactions=connectedDependencies(ids,dataset.links).sort(),files=new Set<string>(),pending=new Set(transactions);
    if(transactions.length>1000)return unavailable('ledger_quarter_lineage_unverified');
    for(const row of dataset.operations){
     budget.tick();if(!pending.delete(row.id))continue;
     for(const evidence of row.imports??[]){budget.tick();if(!uuid.test(evidence.fileId))return unavailable('ledger_quarter_lineage_unverified');files.add(evidence.fileId);}
    }
    if(pending.size||files.size>1000)return unavailable('ledger_quarter_lineage_unverified');
    const accounts=scoped.state.accounts.filter(a=>!a.mergedIntoId);
    // Initial reconciliation loads intervals only once. The existing final
    // window checker independently re-reads each exact endorsed quarter.
    const declared=readExactLedgerCalendar&&proof.quarters.some(q=>q.complete)?
     await readStatementCoverageWithLineage(db,ownerId,scoped,range):null;
    const rows:QuarterRow[]=[];
    for(const q of proof.quarters){
     budget.tick();
     const window={...quarterCoverageInclusive(q.period),...(bankId?{bankId}:{})};
     let exact=false;
     if(declared&&!declared.coverage.limited&&q.complete&&readExactLedgerCalendar&&
       assessStatementCoverage(declared.coverage,window).status==='reconciled'){
      const intervals=declared.intervals.filter(i=>i.from<=window.through&&i.through>=window.from);
      budget.tick(intervals.length+1);
      const subset={intervals,fileIds:intervals.map(i=>i.fileId),coverage:statementCoverage(window,accounts,intervals)};
      const attested=await readExactLedgerCalendar(db,window,dataset,subset);
      if(attested){
       const m=attested.manifest;
       if(attested.assessment.status!=='reconciled'||m.from!==window.from||m.through!==window.through||m.bankId!==bankId||
        !m.fileIds.length||!digest.test(m.digest)||new Set(m.fileIds).size!==m.fileIds.length||m.fileIds.some(id=>!uuid.test(id)))
        return unavailable('ledger_quarter_window_unverified');
       exact=true;for(const id of m.fileIds)files.add(id);
      }
     }
     const minor=totals.get(q.key)??0n;
     rows.push({key:q.key,status:exact?'verified':minor!==0n?'observed':'unknown',minor:exact||minor!==0n?String(minor):null});
    }
    if(files.size>1000||!live(plan))return unavailable('ledger_quarter_lineage_unverified');
    const statements=[...files].sort();
    return emit({quality:rows.every(r=>r.status==='verified')?'exact':'partial',type:'display_result',role:'display',
     referenceEligible:false,value:{rows},provenance:{locator:quarterCoverageLocator,owner:quarterCoverageOwner,
      scope:quarterCoverageScope,source:'workspace_ledger',metric:'expenses',unit:'RUB',stepId:quarterCoverageId,period:proof.period,
      sourcePeriod,...(proof.recipe.depth?{scopeDepth:proof.recipe.depth,quarterScope:proof.recipe.scope}:{}),basisDigest:plan.basisDigest,planDigest:plan.planDigest,inputDigest:recognitionDigest(step),registryHash:plan.registryHash,
      dataRevision,accessRevision,dependencyDigest:recognitionDigest(transactions),fileDigest:recognitionDigest(statements)}},transactions,statements);
   });
  },
  async verifyResult(result:Result,step:JsonObject,d:RecognitionExecution,plan:SealedRecognitionPlan){
   if(!permits(step,d,[],plan)||!same(issued.get(plan)?.receipt,result))return false;
   checked.set(result,plan);return true;
  },
  async verifyOutput(fact:Parameters<RecognitionPlanPorts['verifyOutput']>[0],out:Parameters<RecognitionPlanPorts['verifyOutput']>[1],
   result:Result,d:RecognitionExecution,plan:SealedRecognitionPlan){
   const receipt=inspectQuarterCoverageFact(fact);
   if(!isDescriptor(d)||checked.get(result)!==plan||out.key!==recognitionResultKey||result.outputs[out.key]!==fact||!receipt||
    !same(receipt.recipe,proof.recipe)||!same(receipt.quarters,proof.quarters)||receipt.provenance.sourcePeriod!==sourcePeriod)return false;
   published.add(plan);return true;
  },
  verifyIndependentOutput:async()=>false,
  async readVerifiedLineage(plan:SealedRecognitionPlan){
   return within(async()=>scoped(plan)&&published.has(plan)?issued.get(plan)?.lineage??null:null);
  },
 };
}
