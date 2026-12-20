import { isDeepStrictEqual } from 'node:util';
import { factDisplay } from '../../../packages/analyzer/src/fact-display.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionExecutionDescriptors, recognitionExecutionKey } from './analyzer-recognition-catalogue.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { bindRecognitionLedgerQuery, readRecognitionLedgerComparisonPeriod, verifyRecognitionLedgerCandidate } from './analyzer-recognition-ledger-binding.ts';
import type { recognitionLedgerExecutionPorts } from './analyzer-recognition-ledger-execution.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import type { compileRecognitionPlan, RecognitionBinding, RecognitionExecution, SealedRecognitionPlan, VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import { hasUnfilteredRecognitionComparisonOperand, isRecognitionPeriodMinor, recognitionPeriodDelta as periodDelta, recognitionPeriodDeltaOrder as deltaOrder,
  verifiedRecognitionPeriodDeltaOperands } from './analyzer-recognition-period-comparison-policy.ts';
import type { JsonObject, JsonValue, RecognitionSemantic } from './analyzer-recognition-wire.ts';
import { isRecognitionLedgerSumMetric, recognitionLedgerSumLabels } from './analyzer-recognition-read-contract.ts';
import type { RecognitionLedgerSumMetric } from './analyzer-recognition-read-contract.ts';

import { isIssuedRecognitionLedgerPair } from './analyzer-next-store.ts';
import type { RecognitionLedgerPeriodPair } from './analyzer-recognition-read-contract.ts';
type Coverage=Parameters<typeof compareRecognitionCoverage>[0];
type Obligation=Coverage['obligations'][number];
type Span=Readonly<{start:number;end:number}>;
type Period=Readonly<{start:string;end:string}>;
type Metric=RecognitionLedgerSumMetric;
type Leaf=Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
type ComparisonProof=Readonly<{status:'proven'; frame:RecognitionSourceFrame; nodes:readonly VerifiedRecognitionNode[];
  semantic:RecognitionSemantic; obligations:readonly Obligation[]; bindings:readonly RecognitionBinding[];
  periods:readonly [Period,Period]; metric:Metric}>;
const known=new WeakMap<ComparisonProof,{source:RecognitionExtractionSource;first:Leaf}|{source:RecognitionExtractionSource;pair:RecognitionLedgerPeriodPair}>();
const unresolved=(reason:string)=>({status:'unresolved' as const,reason});
const signature={action:'compute',subject:'report',operation:'compare'} as const;
export const recognitionLedgerComparisonKey=recognitionExecutionKey(signature);
export const recognitionLedgerComparisonOutput='comparison.delta';
const compareOwner='compare_values', scope='known_workspace_accounts';
const total='report.total', values='comparison.values', ids=['cmp-left','cmp-right','cmp'] as const;
const ledgerKey=recognitionExecutionKey({action:'compute',subject:'report',operation:'sum'});
const compareDescriptor=recognitionExecutionDescriptors().find(row=>row.owner===compareOwner&&row.adapter==='ranked_values'&&
  recognitionExecutionKey(row.signature)===recognitionLedgerComparisonKey&&row.outputs.some(o=>o.key===recognitionLedgerComparisonOutput&&
    o.type==='same_quantity_as_operand'&&o.authority==='exact_two_values_same_comparison_basis'));
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
  presentation:'pass',effects:'pass'} as const;
const ws=/[ \t\u00a0\u202f]/u;

const compareVerbs=new Set(['сравни','сопоставь','сравнить','сопоставить']);
const trim=(t:string,a:number,b:number)=>{
  while(a<b&&ws.test(t[a]!))a++;while(a<b&&ws.test(t[b-1]!))b--;
  return {start:a,end:b};
};
const object=(x:JsonValue|undefined):x is JsonObject=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const matches=(a:RecognitionSourceFrame,b:RecognitionSourceFrame)=>a.requestId===b.requestId&&
  a.basisDigest===b.basisDigest&&a.sourceDigest===b.sourceDigest;

/** Two ordered finite operands, each from the same authorized issued turn.
 * The operands use the existing complete ledger amount/civil-period grammar.
 * No guessed metrics, overlapping/double-counted periods, named Ref to history,
 * live-day clipping, implicit ranking, or relative percentage growth. */
export function bindRecognitionLedgerComparison(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  if(!compareDescriptor||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis))
    return unresolved('unavailable_ledger_comparison');
  try{
    const e=source.evidence,t=e.text, whole=trim(t,0,t.length);
    budget.tick(t.length+e.lexical.length);
    if(e.syntax.length||e.lexical.some(x=>x.quoted||x.kind==='entity'))return unresolved('ambiguous_comparison_scope');
    const verbs=e.lexical.filter(x=>x.kind==='operation'&&x.key==='compare'&&x.start===whole.start&&
      compareVerbs.has(t.slice(x.start,x.end).toLocaleLowerCase('ru-RU'))&&ws.test(t[x.end]??''));
    if(verbs.length!==1)return unresolved('explicit_comparison_required');
    const verb=verbs[0]!, found:Array<{left:Leaf;right:Period;sp:Span;connector:Span}>=[];
    const separators=[...t.matchAll(/[ \t\u00a0\u202f]([ис])(?=[ \t\u00a0\u202f])/giu)];
    if(!separators.length||separators.length>16)return unresolved('ambiguous_comparison_operands');
    for(const separator of separators){
      budget.tick();
      const cut=separator.index+1;
      if(cut<=verb.end)continue;
      const leftText=trim(t,verb.end,cut),rightText=trim(t,cut+1,whole.end);
      if(leftText.start>=leftText.end||rightText.start>=rightText.end||t[leftText.end-1]!.match(/[.!?]/u))continue;
      const left=bindRecognitionLedgerQuery(source,basis,budget,{...leftText,id:ids[0]},'explicit_or_bound_relative');
      if(left.status!=='proven')continue;
      const right=readRecognitionLedgerComparisonPeriod(source,basis,{...rightText,id:ids[1]},budget);
      if(right.status==='proved_period')found.push({left,right:right.period,sp:right.span,connector:{start:cut,end:cut+1}});
    }
    if(found.length!==1)return unresolved('unproved_comparison_operands');
    const {left,right,sp,connector}=found[0]!;
    const condition=left.node.conditions?.rows;
    const operand={metric:left.node.parameters?.['analysis.metric'],period:object(condition)?condition.value:undefined};
    if(!hasUnfilteredRecognitionComparisonOperand(operand,left.node))return unresolved('unproved_comparison_scope');
    const {metric,period:primary}=operand;
    if(!(primary.end<=right.start||right.end<=primary.start))return unresolved('overlapping_comparison_periods');
    const periods=[primary,right] as const;
    const refs=ids.slice(0,2).map(ref=>({ref,output:total}));
    const second={...left.node,id:ids[1],conditions:{rows:{field:'period',op:'eq',value:right}},visible:false} as const;
    const consumer={id:ids[2],...signature,visible:true,proof:'true',parameters:{[values]:refs},
      requestedOutputs:[recognitionLedgerComparisonOutput]} as const;
    const nodes=[{...left.node,visible:false},second,consumer];
    const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[
      {...left.expectedTask,emit:false}, {...left.expectedTask,id:ids[1],conditions:second.conditions,emit:false},
      {id:ids[2],...signature,parameters:consumer.parameters},
    ]}));
    // Compare each typed occurrence to its actual decoded counterpart. The
    // comparator scopes the repeated metric; no second metric token is made up.
    const add=(branch:string,owner:string,id:string,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],
      normalized:JsonValue,role:string,span:Span,unit:string|null=null):Obligation=>
      ({id:branch+':'+id,atom:{branch,owner,kind,path,normalized,role,unit,polarity:'positive',scope},start:span.start,end:span.end});
    const rightPeriod=add(ids[1],'ledger','period','condition',['conditions','rows'],second.conditions.rows,'operation_date_interval',sp);
    const op=add(ids[2],compareOwner,'operation','operation',['operation'],signature.operation,'ordered_value_comparison',verb);
    const leftPeriod=left.obligations.find(o=>o.atom.kind==='condition')!;
    const metricTerm=left.obligations.find(o=>o.atom.role==='ledger_metric')!;
    const obs=[rightPeriod,op,
      add(ids[2],compareOwner,'left-ref','reference',['parameters',values,0],refs[0]!,'ordered_ledger_total',leftPeriod,'RUB'),
      add(ids[2],compareOwner,'right-ref','reference',['parameters',values,1],refs[1]!,'ordered_ledger_total',sp,'RUB'),
      // The exact connector is part of the proof of two operands, not an
      // independent task boundary and never an OR/fallback.
      add(ids[2],compareOwner,'pair','parameter',['parameters',values],refs,'two_ordered_operands',connector,'RUB'),
    ];
    const [_,secondTask,compareTask]=semantic.tasks;
    const decodedValues=(compareTask?.parameters as JsonObject)[values] as JsonValue[];
    const normalized=[(secondTask?.conditions as JsonObject).rows!,compareTask!.operation!,decodedValues[0]!,decodedValues[1]!,decodedValues];
    const sharedMetric={...metricTerm.atom,branch:ids[1]};
    if((secondTask?.parameters as JsonObject)['analysis.metric']!==metric||
       !verifyRecognitionLedgerCandidate(left,left.expectedTask,budget)||
       compareRecognitionCoverage({original:t,obligations:obs,claims:[
         ...obs.map((o,i)=>({occurrence:o.id,atom:{...o.atom,normalized:normalized[i]!},sourceObligations:[o.id]})),
         {occurrence:ids[1]+':metric',atom:sharedMetric},
       ],origins:[{kind:'registered_policy',occurrence:ids[1]+':metric',atom:sharedMetric}],issues:[],hard,
       grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')
      return unresolved('invalid_ledger_comparison_proof');
    const bindings=refs.map(({ref,output},i):RecognitionBinding=>({consumer:ids[2],producer:ref,output,path:['inputs',values,i],
      proof:{version:'ordered_fresh_ledger_comparison/1',sourceDigest:source.frame.sourceDigest,basisDigest:source.frame.basisDigest,
        metric,period:periods[i]!,operator:{start:verb.start,end:verb.end},operand:i===0?
          {start:leftPeriod.start,end:leftPeriod.end}:sp,connector,unit:'RUB',scope}}));
    const witness:ComparisonProof=freezeRecognitionValue({status:'proven',frame:source.frame,semantic,periods,metric,nodes,bindings,
      obligations:[...left.obligations,...obs]});
    known.set(witness,{source,first:left});return witness;
  }catch(error){
    if(error instanceof RecognitionWorkLimit)return unresolved('work_limit');
    if(error instanceof TypeError&&error.message==='ANALYZER_SEMANTIC_SCHEMA_INVALID')return unresolved('invalid_semantic');
    throw error;
  }
}


// Closed C04 operator with optional plural anaphora only. Full string, no
// named entity, modifier, quotation, metric, timeframe or side instruction.
// Never query context on a mere occurrence of the verb inside an open request.
const contextualCompare=/^[ \t\u00a0\u202f]*(сравни(?:те|ть)?|сопостав(?:ь(?:те)?|ить))(?:[ \t\u00a0\u202f]+(?:их|оба[ \t\u00a0\u202f]+периода|эти[ \t\u00a0\u202f]+периоды))?[.!?]?[ \t\u00a0\u202f]*(?![\s\S])/iu;
export async function bindRecognitionLedgerPairComparison(source:RecognitionExtractionSource,basis:JsonObject,
 readPair:(()=>Promise<RecognitionLedgerPeriodPair|null>)|undefined,budget:RecognitionWorkBudget){
 if(!compareDescriptor||!readPair||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    !basis.checkpointHead||!basis.checkpointMac||source.evidence.incomplete.length||source.evidence.syntax.length||
    source.evidence.lexical.some(x=>x.quoted||x.kind==='entity'))return unresolved('unavailable_context_comparison');
 const text=source.evidence.text,match=contextualCompare.exec(text);
 if(!match)return unresolved('not_context_comparison');
 const pair=await readPair();
 if(!pair||!isIssuedRecognitionLedgerPair(pair,source.frame)||!isIssuedRecognitionExtractionSource(source)||
    !isRecognitionLedgerSumMetric(pair.metric)||pair.periods[0].end>pair.periods[1].start)return unresolved('no_unique_context_pair');
 const {metric,periods}=pair;
 const operandTasks=periods.map((p,i)=>({id:ids[i]!,action:'compute',subject:'report',operation:'sum',
  parameters:{'analysis.metric':metric},conditions:{rows:{field:'period',op:'eq',value:p}},emit:false} as const));
 const refs=ids.slice(0,2).map(ref=>({ref,output:total}));
 const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[...operandTasks,
  {id:ids[2],...signature,parameters:{[values]:refs}}]}));
 const nodes:VerifiedRecognitionNode[]=[...operandTasks.map(({emit,...t})=>({...t,visible:emit,proof:'true' as const,requestedOutputs:[total]})),
  {id:ids[2],...signature,visible:true,proof:'true',parameters:{[values]:refs},requestedOutputs:[recognitionLedgerComparisonOutput]}];
 const start=text.search(/[^ \t\u00a0\u202f]/u),operator={start,end:start+match[1]!.length};
 const atom=(branch:string,owner:string,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],normalized:JsonValue,role:string):Obligation['atom']=>
  ({branch,owner,kind,path,normalized,role,unit:null,polarity:'positive',scope});
 const op=atom(ids[2],compareOwner,'operation',['operation'],signature.operation,'compare_adjacent_reports');
 const obligations=[{id:'compare-operator',atom:op,...operator}];
 const claims:Coverage['claims'][number][]=[{occurrence:'compare-operator',atom:{...op,normalized:semantic.tasks[2]!.operation!},sourceObligations:['compare-operator']}];
 const origins:Coverage['origins'][number][]=[];
 for(const [i,t] of operandTasks.entries()){
  const decoded=semantic.tasks[i]!;
  for(const [id,path,v,actual,kind] of [
   ['metric',['parameters','analysis.metric'],metric,(decoded.parameters as JsonObject)['analysis.metric']!,'parameter'],
   ['period',['conditions','rows'],t.conditions.rows,(decoded.conditions as JsonObject).rows!,'condition'],
  ] as const){
   const occurrence=t.id+':'+id, a=atom(t.id,'ledger',kind,path,v,id);
   origins.push({occurrence,kind:'authorized_context',atom:a});claims.push({occurrence,atom:{...a,normalized:actual}});
  }
 }
 const refAtom=atom(ids[2],compareOwner,'reference',['parameters',values],refs,'chronological_period_operands');
 origins.push({occurrence:'refs',kind:'registered_policy',atom:refAtom});
 claims.push({occurrence:'refs',atom:{...refAtom,normalized:(semantic.tasks[2]!.parameters as JsonObject)[values]!}});
 if(compareRecognitionCoverage({original:text,obligations,claims,origins,issues:[],hard,grammarComplete:true,model:false,
   readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')return unresolved('invalid_context_pair_semantic');
 const bindings=refs.map(({ref,output},i):RecognitionBinding=>({consumer:ids[2],producer:ref,output,path:['inputs',values,i],
  proof:{version:'fresh_adjacent_ledger_comparison/1',sourceDigest:source.frame.sourceDigest,basisDigest:source.frame.basisDigest,
    chainDigest:recognitionDigest(pair.chain),metric,period:periods[i]!,operator,order:'earlier_then_later',unit:'RUB',scope}}));
 const witness:ComparisonProof=freezeRecognitionValue({status:'proven',frame:source.frame,semantic,periods,metric,nodes,bindings,obligations});
 known.set(witness,{source,pair});return witness;
}
export function recognitionContextPair(proof:ComparisonProof):RecognitionLedgerPeriodPair|null{
 const g=known.get(proof);return g&&'pair' in g?g.pair:null;
}
type PlanProof=Parameters<typeof compileRecognitionPlan>[1];
type Frame=Parameters<PlanProof['current']>[0];
type Bound=Parameters<RecognitionPlanPorts['verifyResultBinding']>[1];
type Fact=Parameters<RecognitionPlanPorts['verifyOutput']>[0];
type StepResult=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Combined=Pick<PlanProof,'verifyNode'|'verifyBinding'>&Pick<RecognitionPlanPorts,'invoke'|'verifyOutput'|'verifyResult'|'verifyIndependentOutput'|
  'materialize'|'verifyResultBinding'|'validateMaterialized'>;
const declined=()=>{throw new TypeError('ANALYZER_LEDGER_COMPARISON_PROOF_REQUIRED');};
const isCompare=(d:RecognitionExecution)=>d.key===recognitionLedgerComparisonKey&&d.owner===compareOwner&&d.adapter==='ranked_values';
const isLedger=(d:RecognitionExecution)=>d.key===ledgerKey&&d.owner==='ledger';

/** This adapter cannot read a row itself. Its two ledger producer ports use
 * the ordinary transaction/lease/fingerprint reachability checks. Compare only
 * those same-turn issuer receipts, in the two ordered typed operand slots. */
export function recognitionLedgerComparisonPorts(witness:ComparisonProof,ledger:ReturnType<typeof recognitionLedgerExecutionPorts>):Combined {
  const grant=known.get(witness);
  if(!grant||!isIssuedRecognitionExtractionSource(grant.source))return declined();
  const live=(frame:RecognitionSourceFrame)=>matches(frame,witness.frame)&&isIssuedRecognitionExtractionSource(grant.source)&&
    (!('pair' in grant)||isIssuedRecognitionLedgerPair(grant.pair,frame));
  const scopeOkay=(plan:SealedRecognitionPlan)=>live(plan)&&isDeepStrictEqual(plan.bindings,witness.bindings)&&
    isDeepStrictEqual(plan.nodes,witness.nodes)&&isDeepStrictEqual(plan.visibleRoots,[ids[2]]);
  const recorded=new WeakMap<SealedRecognitionPlan,Map<string,Fact>>(), admitted=new WeakMap<Bound,SealedRecognitionPlan>();
  const issued=new WeakMap<SealedRecognitionPlan,{receipt:StepResult;input:JsonObject}>(), checked=new WeakMap<StepResult,SealedRecognitionPlan>();
  function exactLedgerFact(fact:Fact,stepId:string,plan:SealedRecognitionPlan){
    const i=ids.indexOf(stepId as typeof ids[number]), p=fact.provenance, period=witness.periods[i];
    const step=plan.plan.steps.find(s=>s.id===stepId), cov=p.coverage;
    return (i===0||i===1)&&!!step&&!!period&&fact.quality==='exact'&&fact.referenceEligible&&fact.type==='money'&&fact.role==='money'&&
      isRecognitionPeriodMinor(fact.value)&&p.unit==='RUB'&&p.encoding==='minor_integer_string'&&p.owner==='ledger'&&
      p.source==='workspace_ledger'&&p.scope===scope&&p.flow==='period_total'&&p.metric===witness.metric&&
      p.stepId===stepId&&p.planDigest===plan.planDigest&&p.basisDigest===plan.basisDigest&&p.registryHash===plan.registryHash&&
      p.inputDigest===recognitionDigest(step)&&p.dataRevision===plan.basis.dataRevision&&p.accessRevision===plan.basis.accessRevision&&
      isDeepStrictEqual(p.period,period)&&object(cov)&&cov.status==='reconciled'&&cov.from===period.start&&
      cov.through===new Date(Date.parse(period.end)-86_400_000).toISOString().slice(0,10)&&
      typeof p.dependencyDigest==='string'&&/^[a-f0-9]{64}$/u.test(p.dependencyDigest);
  }
  function verifyEdge(edge:RecognitionBinding,r:Bound,d:RecognitionExecution,plan:SealedRecognitionPlan) {
    if(!scopeOkay(plan)||!isCompare(d)||!witness.bindings.some(x=>isDeepStrictEqual(x,edge))||r.producer!==edge.producer||
       r.output!==total||r.basisDigest!==plan.basisDigest||!exactLedgerFact(r,r.producer,plan))return false;
    const {producer:_p,output:_o,basisDigest:_b,...value}=r;
    return isDeepStrictEqual(value,recorded.get(plan)?.get(r.producer));
  }
  function accepts(step:JsonObject, d:RecognitionExecution, links:Parameters<RecognitionPlanPorts['invoke']>[2],plan:SealedRecognitionPlan){
    if(!scopeOkay(plan)||step.operation!==d.key)return false;
    const sealed=plan.plan.steps.find(s=>s.id===step.id);
    if(!sealed)return false;
    if(isLedger(d))return !links.length&&ids.slice(0,2).includes(String(step.id) as typeof ids[0])&&isDeepStrictEqual(step,sealed);
    if(!isCompare(d)||step.id!==ids[2]||links.length!==2)return false;
    const inputs=witness.bindings.map(e=>links.find(x=>isDeepStrictEqual(x.binding,e)));
    return inputs.every((x,i)=>x&&admitted.get(x.receipt)===plan&&verifyEdge(witness.bindings[i]!,x.receipt,d,plan))&&
      isDeepStrictEqual(step,{...sealed,inputs:{[values]:inputs.map(x=>x!.receipt.value)}});
  }
  return {
    async verifyNode(node,d,frame,budget){
      if(!live(frame)||d.key!==recognitionExecutionKey(node)||!witness.nodes.some(n=>isDeepStrictEqual(n,node)))return false;
      if(isLedger(d))return 'first' in grant?verifyRecognitionLedgerCandidate(grant.first,grant.first.expectedTask,budget):
        isIssuedRecognitionLedgerPair(grant.pair,frame);
      return isCompare(d);
    },
    async verifyBinding(edge,output,d,frame){
      return live(frame)&&isCompare(d)&&output.key===total&&output.type==='quantity_from_metric'&&output.reference==='conditional'&&
        witness.bindings.some(x=>isDeepStrictEqual(x,edge));
    },
    async verifyResultBinding(edge,r,d,plan){
      if(!verifyEdge(edge,r,d,plan))return false;admitted.set(r,plan);return true;
    },
    async materialize(edge,r,d,plan,budget){
      budget.tick();
      if(admitted.get(r)!==plan||!verifyEdge(edge,r,d,plan))return declined();
      return {value:r.value,basisDigest:plan.basisDigest,receiptDigest:recognitionDigest(r)};
    },
    async validateMaterialized(step,d,links,plan){return accepts(step,d,links,plan);},
    async invoke(step,d,links,plan,budget){
      if(!accepts(step,d,links,plan))return declined();
      if(isLedger(d))return ledger.invoke(step,d,links,plan,budget);
      const operands=(step.inputs as JsonObject)[values] as string[];
      if(operands.length!==2||operands.some(x=>!isRecognitionPeriodMinor(x)))return declined();
      const value=periodDelta(operands[0]!,operands[1]!);
      const receipt:StepResult=freezeRecognitionValue({stepId:ids[2],executionKey:d.key,basisDigest:plan.basisDigest,status:'ok',
        outputs:{[recognitionLedgerComparisonOutput]:{quality:'exact',type:'money',role:'money',referenceEligible:false,value,
          provenance:{owner:compareOwner,source:'fresh_ledger_comparison',scope,unit:'RUB',encoding:'minor_integer_string',
            metric:witness.metric,periods:[...witness.periods],orderedMinor:operands,deltaOrder,dataRevision:plan.basis.dataRevision!,
            accessRevision:plan.basis.accessRevision!,stepId:ids[2],planDigest:plan.planDigest,basisDigest:plan.basisDigest,
            registryHash:plan.registryHash,inputDigest:recognitionDigest(step),
            receipts:witness.bindings.map(edge=>recognitionDigest(links.find(x=>isDeepStrictEqual(x.binding,edge))!.receipt))}}}});
      issued.set(plan,{receipt,input:step});return receipt;
    },
    async verifyResult(result,step,d,plan,budget){
      if(!scopeOkay(plan))return false;
      if(isLedger(d))return ledger.verifyResult(result,step,d,plan,budget);
      const r=issued.get(plan);
      if(!r||!isCompare(d)||!isDeepStrictEqual(r.receipt,result)||!isDeepStrictEqual(r.input,step))return false;
      checked.set(result,plan);return true;
    },
    async verifyOutput(fact,output,result,d,plan,budget){
      if(!scopeOkay(plan))return false;
      if(isLedger(d)){
        if(!await ledger.verifyOutput(fact,output,result,d,plan,budget))return false;
        if(fact.quality==='exact'){
          if(result.status!=='ok'||output.key!==total||!exactLedgerFact(fact,result.stepId,plan))return false;
          if(!recorded.has(plan))recorded.set(plan,new Map());recorded.get(plan)!.set(result.stepId,fact);
        }
        return true;
      }
      return isCompare(d)&&checked.get(result)===plan&&output.key===recognitionLedgerComparisonOutput&&
        output.type==='same_quantity_as_operand'&&result.outputs[output.key]===fact&&fact.quality==='exact'&&!fact.referenceEligible;
    },
    verifyIndependentOutput:async()=>false,
  };
}

export function recognitionLedgerComparisonText(proof:ComparisonProof,fact:Fact):string|null{
  const {provenance:p}=fact, minor=verifiedRecognitionPeriodDeltaOperands(fact), issued=known.get(proof);
  if(!issued||!isIssuedRecognitionExtractionSource(issued.source)||fact.type!=='money'||fact.role!=='money'||
     fact.referenceEligible||p.unit!=='RUB'||p.metric!==proof.metric||!isDeepStrictEqual(p.periods,proof.periods)||
     !minor||typeof fact.value!=='string')return null;
  const [a,b]=proof.periods, label=recognitionLedgerSumLabels[proof.metric];
  return label+' по сверенным выпискам известных счетов:\n'+
    '1. С '+a.start+' до '+a.end+' (не включая): '+factDisplay(minor[0],'money')+'.\n'+
    '2. С '+b.start+' до '+b.end+' (не включая): '+factDisplay(minor[1],'money')+'.\n'+
    'Разница (второй период минус первый): '+factDisplay(fact.value,'money')+'.';
}
