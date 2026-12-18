import { isDeepStrictEqual } from 'node:util';
import { calculatorRateBasisPoints } from '../../../packages/analyzer/src/calculators.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, verifyRecognitionCalculatorCandidate } from './analyzer-recognition-calculator-binding.ts';
import { recognitionCalculatorExecutionPorts } from './analyzer-recognition-calculator-execution.ts';
import { recognitionExecutionKey, recognitionLeafSignature } from './analyzer-recognition-catalogue.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import { proposeRecognitionScalarAt } from './analyzer-recognition-literal.ts';
import type { compileRecognitionPlan, RecognitionBinding, RecognitionExecution, SealedRecognitionPlan, VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { bindRecognitionScalar } from './analyzer-recognition-reference.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject, RecognitionSemantic } from './analyzer-recognition-wire.ts';

type Coverage=Parameters<typeof compareRecognitionCoverage>[0];
type Item=Coverage['obligations'][number];
type Span=Readonly<{start:number;end:number}>;
type Root=Extract<ReturnType<typeof bindRecognitionCalculatorQuery>,{status:'proven'}>;
type ProducerCase=Readonly<{owner:'deposit'|'loan'; flow:'stock'|'once_amount'|'period_total'; locator:string}>;
const supported:ReadonlyMap<string,ProducerCase>=new Map<string,ProducerCase>([
  ['deposit.ending',{owner:'deposit',flow:'stock',locator:'endingMinor'}],
  ['deposit.interest',{owner:'deposit',flow:'period_total',locator:'interestMinor'}],
  ['deposit.contributed',{owner:'deposit',flow:'period_total',locator:'contributedMinor'}],
  ['loan.principal',{owner:'loan',flow:'once_amount',locator:'principalMinor'}],
  ['loan.interest',{owner:'loan',flow:'period_total',locator:'interestMinor'}],
  ['loan.total_paid',{owner:'loan',flow:'period_total',locator:'totalPaidMinor'}],
]);
const rateLeaf=recognitionLeafSignature('percentage'),rateKey=recognitionExecutionKey(rateLeaf);
const destination='scenario.base', rateRole='scenario.percent', pId='t1', cId='t2';
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
  presentation:'pass',effects:'pass'} as const;
const unresolved=(reason:string)=>({status:'unresolved' as const,reason});
const ws=/\s/u;
const trim=(t:string,a:number,b:number)=>{while(a<b&&ws.test(t[a]!))a++;while(a<b&&ws.test(t[b-1]!))b--;return {start:a,end:b};};
const fold=(s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е');
const arithmetic=new Set(['рассчитай','посчитай','вычисли','подсчитай','рассчитайте','посчитайте','рассчитать','посчитать','вычислить','подсчитать']);
type Proof=Readonly<{status:'proven'; frame:RecognitionSourceFrame; producer:Root; nodes:readonly VerifiedRecognitionNode[];
  semantic:RecognitionSemantic; obligations:readonly Item[]; binding:RecognitionBinding}>;
const known=new WeakMap<Proof,RecognitionExtractionSource>();
type PlanProof=Parameters<typeof compileRecognitionPlan>[1];
type Frame=Parameters<PlanProof['current']>[0];
const matchesFrame=(a:RecognitionSourceFrame,b:RecognitionSourceFrame)=>a.requestId===b.requestId&&
  a.basisDigest===b.basisDigest&&a.sourceDigest===b.sourceDigest;

/** Exactly one earlier native producer with all explicit parameters, then a
 * percent of ONE NAMED monetary output from THAT result in the very same text.
 * A sequence marker establishes order, never a data edge by itself. A bare
 * “от полученной суммы” is ambiguous for e.g. a deposit with multiple outputs.
 * No lookup in chat history, coercion of monthly payments, or implicit Ref. */
export function bindRecognitionMoneyResultPercentage(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    typeof basis.accessRevision!=='string'||!basis.accessRevision||typeof basis.dataRevision!=='string'||!basis.dataRevision)
    return unresolved('unavailable_reference_frame');
  try{
    const e=source.evidence,t=e.text;budget.tick(t.length+e.lexical.length);
    if(e.syntax.length)return unresolved('ambiguous_reference_source');
    // Match the longest sequence marker at one exact locus (“а после этого”).
    const seq=e.lexical.filter(x=>x.kind==='marker'&&x.key==='sequence'&&!x.quoted);
    // A single candidate may have overlapping longer/shorter synonyms. Two
    // disjoint loci are never one relation. Linear work even for a long string
    // of sequence markers; never compare every marker against every other one.
    let widest:typeof seq[number]|undefined;
    for(const n of seq){budget.tick();if(!widest||n.end-n.start>widest.end-widest.start)widest=n;}
    const markers=widest&&seq.every(n=>n.start>=widest!.start&&n.end<=widest!.end)?[widest]:[];
    if(markers.length!==1)return unresolved('missing_unique_sequence');
    const m=markers[0]!, prefix=trim(t,0,m.start);
    if(prefix.end<=prefix.start||![';',','].includes(t[prefix.end-1]!))return unresolved('missing_clause_boundary');
    const left=trim(t,prefix.start,prefix.end-1);
    const producer=bindRecognitionCalculatorQuery(source,basis,budget,{...left,id:pId});
    if(producer.status!=='proven'||!['deposit','loan'].includes(producer.node.operation??''))return unresolved('unproved_producer');
    let right=trim(t,m.end,t.length);
    if(right.start<=m.end||right.end<=right.start)return unresolved('unproved_consumer');
    if(/[.!?]/u.test(t[right.end-1]!))right=trim(t,right.start,right.end-1);
    const verb=e.lexical.filter(x=>!x.quoted&&x.kind==='action'&&x.key==='compute'&&x.start===right.start&&
      x.end<right.end&&arithmetic.has(fold(t.slice(x.start,x.end))));
    if(verb.length!==1)return unresolved('unproved_consumer');
    const action=verb[0]!, connectors=e.lexical.filter(x=>x.start>action.end&&x.end<right.end&&!x.quoted&&x.kind==='marker'&&x.key==='from_result');
    if(connectors.length!==1)return unresolved('missing_explicit_result_binding');
    const from=connectors[0]!, cut=trim(t,from.end,right.end);
    // Closed explicit output label: “из результата: итог вклада”. Candidate phrases
    // describing a remainder or an amount available for spending prove another concept.
    const relation=fold(t.slice(from.start,from.end));
    if(!['из результата','от полученной суммы'].includes(relation)||t[cut.start]!==':')return unresolved('unproved_output_role');
    const outSpan=trim(t,cut.start+1,right.end);
    const outputs=e.lexical.filter(x=>!x.quoted&&x.kind==='output'&&x.start===outSpan.start&&x.end===outSpan.end&&
      supported.get(x.key)?.owner===producer.node.operation);
    if(outputs.length!==1)return unresolved('unknown_or_ambiguous_named_output');
    // The full output cell is forced by the literal relation and a unique
    // registered output of the proved producer. Only proper submatches in
    // that exact typed cell are annotation, never authorization. Outside,
    // crossing and exact-equal references can express genuine user scope.
    if(e.lexical.some(x=>x.kind==='entity'&&!(relation==='из результата'&&x.start>=outSpan.start&&x.end<=outSpan.end&&
      (x.start>outSpan.start||x.end<outSpan.end))))return unresolved('ambiguous_reference_source');
    const output=outputs[0]!.key,caseOf=supported.get(output)!;
    const valueSpan=trim(t,action.end,from.start);
    if(valueSpan.start<=action.end||valueSpan.end>=from.start)return unresolved('unseparated_percentage');
    const percent=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:rateKey,variant:'registered',path:[rateRole],mode:'hypothesis'},budget,valueSpan);
    if(percent.status!=='scalar_proposal')return unresolved('unproved_percentage');
    // The slot codec checks the wire type; call the existing native scalar
    // validator for its financial domain. Neither value conversion nor a
    // fabricated base is needed to validate a hypothetical rate in advance.
    try{calculatorRateBasisPoints(percent.normalizedValue);}catch(error){
      if(error instanceof TypeError&&error.message==='CALCULATOR_INPUT_INVALID')return unresolved('invalid_percentage');
      throw error;
    }
    const ref={ref:pId,output}, params={[destination]:ref,[rateRole]:percent.normalizedValue};
    const consumer={id:cId,...rateLeaf,parameters:params};
    const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[producer.expectedTask,consumer]}));
    const node:VerifiedRecognitionNode={...consumer,variant:'registered',visible:true,proof:'true'};
    const binding:RecognitionBinding={consumer:cId,producer:pId,output,path:['inputs',destination],proof:{
      version:'same-turn-finite-percentage/1',sourceDigest:source.frame.sourceDigest,basisDigest:source.frame.basisDigest,
      producerOutput:outSpan,relationship:{start:from.start,end:from.end},sequence:{start:m.start,end:m.end},unit:'RUB',flow:caseOf.flow,
    }};
    const obs:Item[]=[];
    const obligation=(id:string,kind:Item['atom']['kind'],path:string[],normalized:Item['atom']['normalized'],role:string,unit:string|null,span:Span)=>{
      obs.push({id:cId+':'+id,atom:{branch:cId,owner:'percentage',kind,path,normalized,role,unit,polarity:'positive',scope:'hypothetical'},
        start:span.start,end:span.end});
    };
    obligation('action','intent',['action'],consumer.action,'arithmetic_calculation',null,action);
    obligation('subject','subject',['subject'],consumer.subject,'typed_subject',null,valueSpan);
    obligation('operation','operation',['operation'],consumer.operation!,'registry_operation',null,valueSpan);
    obligation('value','parameter',['parameters',rateRole],percent.normalizedValue,rateRole,'percent',valueSpan);
    for(const [id,span] of [['sequence',m],['binding',from],['output',outSpan]] as const)
      obligation(id,'reference',['parameters',destination],ref,destination,'RUB',span);
    const actual=semantic.tasks[1]!;
    const claims=obs.map(o=>({occurrence:o.id,atom:{...o.atom,normalized:o.atom.path.length===1?actual[String(o.atom.path[0])]!:
      (actual.parameters as JsonObject)[String(o.atom.path[1])]!},sourceObligations:[o.id]}));
    if(compareRecognitionCoverage({original:t,obligations:obs,claims,origins:[],issues:[],hard,grammarComplete:true,
      model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')return unresolved('unproved_dependency');
    const witness:Proof=freezeRecognitionValue({status:'proven',frame:source.frame,producer,nodes:[producer.node,node],semantic,
      binding,obligations:[...producer.obligations,...obs]});known.set(witness,source);return witness;
  }catch(error){if(error instanceof RecognitionWorkLimit)return unresolved('work_limit');
    if(error instanceof TypeError&&error.message==='ANALYZER_SEMANTIC_SCHEMA_INVALID')return unresolved('invalid_semantic');
    throw error;}
}

type Combined=Pick<PlanProof,'verifyNode'|'verifyBinding'>&Pick<RecognitionPlanPorts,'invoke'|'verifyOutput'|'verifyResult'|'verifyIndependentOutput'|
  'materialize'|'verifyResultBinding'|'validateMaterialized'>;
type Bound=Parameters<RecognitionPlanPorts['verifyResultBinding']>[1];
type Fact=Parameters<RecognitionPlanPorts['verifyOutput']>[0];
/** A request-local native adapter. Its issuer is a full source proof, never
 * user-provided Ref/JSON. The generic executor still owns ordering and calls
 * the caller's existing lease/current fences before and after each invocation. */
export function recognitionMoneyResultPercentagePorts(witness:Proof):Combined{
  const source=known.get(witness);
  if(!source||!isIssuedRecognitionExtractionSource(source))throw new TypeError('ANALYZER_UNISSUED_PERCENTAGE_EDGE');
  const native=recognitionCalculatorExecutionPorts();
  const receipts=new WeakMap<SealedRecognitionPlan,Fact>(), verified=new WeakMap<Bound,SealedRecognitionPlan>();
  const e=witness.binding, product=supported.get(e.output)!;
  const live=(frame:Frame)=>isIssuedRecognitionExtractionSource(source)&&matchesFrame(frame,witness.frame);
  const scope=(plan:SealedRecognitionPlan)=>live(plan)&&plan.bindings.length===1&&isDeepStrictEqual(plan.bindings[0],e)&&
    isDeepStrictEqual(plan.nodes,witness.nodes);
  const destinationOK=(descriptor:RecognitionExecution)=>descriptor.key===rateKey&&descriptor.owner==='percentage'&&descriptor.adapter==='calculator';
  const refused=()=>{throw new TypeError('ANALYZER_PERCENTAGE_EDGE_UNPROVED');};
  function transformed(edge:RecognitionBinding,receipt:Bound,descriptor:RecognitionExecution,plan:SealedRecognitionPlan,budget:RecognitionWorkBudget){
    const original=receipts.get(plan);
    if(!original||!scope(plan)||!destinationOK(descriptor)||!isDeepStrictEqual(edge,e)||receipt.quality!=='exact'||
      receipt.producer!==e.producer||receipt.output!==e.output||receipt.basisDigest!==plan.basisDigest)return null;
    const {producer:_p,output:_o,basisDigest:_b,...value}=receipt;
    if(!isDeepStrictEqual(value,original))return null;
    const common={snapshot:plan.basisDigest,accessRevision:String(plan.basis.accessRevision)};
    const result=bindRecognitionScalar({...common,verified:true,success:true,accessible:true,knownOutputType:true,
      scope:plan.sourceDigest,producer:e.producer,output:e.output,normalizedValue:receipt.value,dimension:'money',
      role:receipt.role,flow:product.flow,currency:'RUB',actual:false},
      {...common,sourceScope:plan.sourceDigest,occurrence:e.consumer,executionKey:rateKey,variant:'registered',path:[destination],
        branchResolved:true,hypothesis:true,flow:'once_amount',slotFlowProved:true},
      {producer:e.producer,output:e.output,consumer:e.consumer,uniqueBinding:true,explicitBinding:true,
        provenanceCompatible:true,explicitHypotheticalAssignment:true},budget);
    return result.status==='admit_materialization'?result.normalizedValue:null;
  }
  return {
    ...native,
    async verifyNode(node,descriptor,frame,budget){
      if(!live(frame)||descriptor.adapter!=='calculator'||descriptor.key!==recognitionExecutionKey(node)||
        !verifyRecognitionCalculatorCandidate(witness.producer,witness.producer.expectedTask,budget))return false;
      return witness.nodes.some(n=>isDeepStrictEqual(n,node));
    },
    async verifyBinding(binding,output,consumer,frame){
      return live(frame)&&isDeepStrictEqual(binding,e)&&output.key===e.output&&output.reference===true&&
        output.type==='money'&&output.role==='money'&&destinationOK(consumer);
    },
    async verifyOutput(fact,descriptor,result,execution,plan,budget){
      if(!scope(plan)||!await native.verifyOutput(fact,descriptor,result,execution,plan,budget))return false;
      if(result.stepId===e.producer&&descriptor.key===e.output){
        const p=fact.provenance,step=plan.plan.steps.find(s=>s.id===e.producer);
        if(!step||result.status!=='ok'||execution.owner!==product.owner||fact.quality!=='exact'||!fact.referenceEligible||
          fact.type!=='money'||fact.role!=='money'||p.unit!=='RUB'||p.encoding!=='minor_integer_string'||
          p.owner!==product.owner||p.variant!=='registered'||p.locator!==product.locator||p.stepId!==e.producer||
          p.planDigest!==plan.planDigest||p.basisDigest!==plan.basisDigest||p.registryHash!==plan.registryHash||
          p.inputDigest!==recognitionDigest(step)||!isDeepStrictEqual(p.sourceReceipts,[]))return false;
        receipts.set(plan,fact);
      }
      return true;
    },
    async verifyResultBinding(edge,receipt,descriptor,plan,budget){
      if(transformed(edge,receipt,descriptor,plan,budget)===null)return false;
      verified.set(receipt,plan);return true;
    },
    async materialize(edge,receipt,descriptor,plan,budget){
      if(verified.get(receipt)!==plan)return refused();
      const value=transformed(edge,receipt,descriptor,plan,budget);
      if(value===null)return refused();
      return {value,basisDigest:plan.basisDigest,receiptDigest:recognitionDigest(receipt)};
    },
    async validateMaterialized(step,execution,links,plan){
      if(!scope(plan))return false;
      const sealed=plan.plan.steps.find(x=>x.id===step.id);
      if(!sealed||step.operation!==execution.key)return false;
      if(step.id===e.producer)return execution.owner===product.owner&&!links.length&&isDeepStrictEqual(step,sealed);
      if(step.id!==e.consumer||!destinationOK(execution)||links.length!==1||!isDeepStrictEqual(links[0]!.binding,e)||
        verified.get(links[0]!.receipt)!==plan)return false;
      return isDeepStrictEqual(step,{...sealed,inputs:{...(sealed.inputs as JsonObject),[destination]:links[0]!.receipt.value}});
    },
  };
}
