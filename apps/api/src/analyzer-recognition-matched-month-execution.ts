import {isDeepStrictEqual as same} from 'node:util';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {percentageChange} from '../../../packages/finance-core/src/overview.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionCalendarBankDataset} from './analyzer-recognition-ledger-window.ts';
import {isIssuedRecognitionCertifiedCivilComparison,matchedMonthKey,matchedMonthLocator,matchedMonthWindows,
 halfOpenMatchedMonthRange,sameMatchedMonthOperandDay,type CertifiedCivilComparisonProof} from './analyzer-recognition-matched-month.ts';
import {explicitRelativeCivilLocator,explicitRelativeCivilPolicy} from './analyzer-recognition-explicit-relative-period.ts';
import type {NextRecognitionStoreContext} from './analyzer-next-store.ts';
import {recognitionStepDescriptor,type RecognitionExecution,type SealedRecognitionPlan,type VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {operationsDataset} from './operations.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';

type Frame=Pick<SealedRecognitionPlan,'basisDigest'|'sourceDigest'|'requestId'>;
type Context=Pick<NextRecognitionStoreContext,'basis'|'within'|'readExactLedgerCalendar'>;
type Receipt=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Lineage=Readonly<{transactions:readonly string[];statements:readonly string[]}>;
const invalid=()=>{throw new TypeError('ANALYZER_MATCHED_MONTH_SCOPE_MISMATCH');};
const isDescriptor=(d:RecognitionExecution)=>d.key===matchedMonthKey&&d.owner==='ledger';
const checksum=/^[a-f0-9]{64}$/u,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u,day=86_400_000;

/** One authorized snapshot, one existing custom comparison calculation, two
 * independently attested civil windows. Never pass an observed amount or a
 * single confirmed side to the standard comparison renderer. */
export function recognitionCertifiedCivilComparisonPorts(proof:CertifiedCivilComparisonProof,source:RecognitionExtractionSource,context:Context){
 const {basis,within,readExactLedgerCalendar}=context,{ownerId,generation,dataRevision,accessRevision,asOf,timezone}=basis;
 if(typeof ownerId!=='string'||typeof generation!=='string'||typeof asOf!=='string'||typeof timezone!=='string'||
   typeof dataRevision!=='string'||typeof accessRevision!=='string'||recognitionDigest(basis)!==proof.frame.basisDigest)return invalid();
 const now=new Date(asOf),timezoneName=timezone,id=proof.node.id;
 const explicit=proof.mode==='explicit_closed_relative_periods',
  locator=explicit?explicitRelativeCivilLocator:matchedMonthLocator;
 const {bankId}=proof.input,windows=matchedMonthWindows(proof.calendar,bankId),periods=[proof.calendar.current,proof.calendar.base].map(halfOpenMatchedMonthRange);
 const inPeriod=(stamp:string)=>periods.some(p=>stamp>=p.start&&stamp<p.end);
 const near=(instant:number)=>periods.some(p=>instant>=Date.parse(p.start)-day&&instant<Date.parse(p.end)+day);
 const live=(f:Frame)=>isIssuedRecognitionCertifiedCivilComparison(proof,source)&&f.requestId===proof.frame.requestId&&
  f.sourceDigest===proof.frame.sourceDigest&&f.basisDigest===proof.frame.basisDigest;
 const scoped=(p:SealedRecognitionPlan)=>live(p)&&!p.bindings.length&&!p.blocked.length&&!p.pruned.length&&
  same(p.nodes,[proof.node])&&same(p.visibleRoots,[id])&&same(p.plan.outputs,[{ref:id,output:recognitionResultKey}]);
 const permits=(step:JsonObject,d:RecognitionExecution,sources:readonly unknown[],p:SealedRecognitionPlan)=>{
  const sealed=p.plan.steps.length===1?p.plan.steps[0]:undefined;
  return !!sealed&&scoped(p)&&!sources.length&&isDescriptor(d)&&recognitionStepDescriptor(p,sealed)===d&&same(step,sealed)&&
   same(step.inputs,{...proof.node.parameters,...proof.node.conditions});
 };
 const issued=new WeakMap<SealedRecognitionPlan,{receipt:Receipt;lineage:Lineage}>(),invoked=new WeakSet<SealedRecognitionPlan>();
 const checked=new WeakMap<Receipt,SealedRecognitionPlan>(),published=new WeakSet<SealedRecognitionPlan>();
 return {
  verifyNode:async(node:VerifiedRecognitionNode,d:RecognitionExecution,f:Frame)=>live(f)&&isDescriptor(d)&&same(node,proof.node),
  verifyBinding:async()=>false,verifyResultBinding:async()=>false,materialize:async()=>invalid(),
  validateMaterialized:async(...a:Parameters<RecognitionPlanPorts['validateMaterialized']>)=>permits(a[0],a[1],a[2],a[3]),
  async invoke(...[step,d,sources,plan,budget]:Parameters<RecognitionPlanPorts['invoke']>){
   if(!permits(step,d,sources,plan)||invoked.has(plan))return invalid();
   invoked.add(plan);
   const emit=(fact:Receipt['outputs'][string],transactions:readonly string[]=[],statements:readonly string[]=[])=>{
    const receipt:Receipt=freezeRecognitionValue({stepId:id,basisDigest:plan.basisDigest,executionKey:d.key,
     status:fact.quality==='exact'?'ok':'unavailable',outputs:{[recognitionResultKey]:fact}});
    issued.set(plan,{receipt,lineage:freezeRecognitionValue({transactions:[...transactions],statements:[...statements]})});return receipt;
   };
   const unavailable=()=>emit({quality:'unavailable',reason:explicit?'ledger_explicit_relative_windows_unverified':'ledger_matched_scope_unverified'});
   if(!readExactLedgerCalendar)return unavailable();
   return within(async db=>{
    const dataset=await operationsDataset(db,ownerId);
    if(!live(plan)||dataset.state.generation!==generation||dataset.state.revision!==dataRevision)return invalid();
    budget.tick(dataset.operations.length+dataset.links.length+1);
    if(dataset.operations.length>10000||dataset.links.length>20000)return unavailable();
    const scopedDataset=bankId?recognitionCalendarBankDataset(dataset,bankId):dataset;
    if(!scopedDataset)return unavailable();
    for(const row of scopedDataset.operations){
     budget.tick();
     if(row.date.precision!=='instant')continue;
     const instant=new Date(row.date.instant);
     if(!near(+instant))continue;
     const local=profileCalendar(instant,timezoneName).currentDate,booked=operationDay(row.date);
     if(row.date.sourceOffsetMinutes==null||!sameMatchedMonthOperandDay(periods,booked,local)||+instant>+now&&inPeriod(local))return unavailable();
    }
    const files=new Set<string>();
    for(const window of windows){
     budget.tick();
     const found=await readExactLedgerCalendar(db,window,dataset,undefined);
     const m=found?.manifest;
     if(!m||m.from!==window.from||m.through!==window.through||m.bankId!==bankId||found.assessment.status!=='reconciled'||
        !m.fileIds.length||!checksum.test(m.digest)||new Set(m.fileIds).size!==m.fileIds.length||m.fileIds.some(id=>!uuid.test(id)))return unavailable();
     for(const file of m.fileIds)files.add(file);
    }
    const {answer,dependencyIds}=await calculateAnalyzerQuery(db,ownerId,proof.query,now,
     {mode:'deterministic',periodFromQuestion:true,followUp:false,timezone:timezoneName},dataset);
    const {result,analysis,query}=answer,metric=proof.input.metric;
    const comparisonFilter={...proof.query.filter,...proof.calendar.base};
    if(answer.generation!==generation||answer.revision!==dataRevision||!same(query,proof.query)||!result||
      !same(result.filter,proof.query.filter)||!same(result.comparisonFilter,comparisonFilter)||
      !analysis?.comparison||analysis.value===null||analysis.value!==result.totals[metric]||
      analysis.comparison.previousValue!==result.previousTotals[metric]||
      analysis.comparison.difference!==String(BigInt(analysis.value)-BigInt(analysis.comparison.previousValue)))return unavailable();
    const transactions=[...new Set(dependencyIds)].sort(),pending=new Set(transactions);
    for(const row of dataset.operations){
     budget.tick();if(!pending.delete(row.id))continue;
     for(const source of row.imports??[]){budget.tick();if(!uuid.test(source.fileId))return unavailable();files.add(source.fileId);}
    }
    const statements=[...files].sort();
    if(pending.size)return unavailable();
    if(transactions.length>1000||statements.length>1000||transactions.some(id=>!uuid.test(id))||!live(plan))return unavailable();
    return emit({quality:'exact',type:'display_result',role:'display',referenceEligible:false,
     value:{query,comparisonFilter,analysis:{version:'cashneuro-analysis/1',statistic:'sum',unit:'money',
      value:analysis.value,sum:analysis.value,count:analysis.count,mean:null,median:null,minimum:null,maximum:null,notes:[],
      comparison:{...analysis.comparison,percentageChange:percentageChange(analysis.value,analysis.comparison.previousValue)}}} as unknown as JsonObject,
     provenance:{locator,owner:'ledger',source:'workspace_ledger',unit:'RUB',stepId:id,
      metric,periods,...(proof.mode==='explicit_closed_relative_periods'?{policy:explicitRelativeCivilPolicy,grain:proof.input.grain}:{policy:proof.input.policy}),
      asOf,timezone,...(bankId?{bankId}:{}),basisDigest:plan.basisDigest,
      planDigest:plan.planDigest,inputDigest:recognitionDigest(step),registryHash:plan.registryHash,dataRevision,accessRevision,
      dependencyDigest:recognitionDigest(transactions),fileDigest:recognitionDigest(statements)}},transactions,statements);
   });
  },
  async verifyResult(result:Receipt,step:JsonObject,d:RecognitionExecution,p:SealedRecognitionPlan){
   if(!permits(step,d,[],p)||!same(issued.get(p)?.receipt,result))return false;
   checked.set(result,p);return true;
  },
  async verifyOutput(fact:Parameters<RecognitionPlanPorts['verifyOutput']>[0],out:Parameters<RecognitionPlanPorts['verifyOutput']>[1],
    result:Receipt,d:RecognitionExecution,p:SealedRecognitionPlan){
   const valid=scoped(p)&&checked.get(result)===p&&isDescriptor(d)&&out.key===recognitionResultKey&&
    result.outputs[recognitionResultKey]===fact&&fact.quality==='exact'&&fact.type==='display_result'&&!fact.referenceEligible;
   if(valid)published.add(p);
   return valid;
  },
  verifyIndependentOutput:async()=>false,
  async readVerifiedLineage(p:SealedRecognitionPlan){
   if(!scoped(p)||!published.has(p))return null;
   return within(async()=>scoped(p)?issued.get(p)?.lineage??null:null);
  },
 };
}
