import {isDeepStrictEqual as same} from 'node:util';
import {calculatorMoneyInputMaximumMinor} from '../../../packages/analyzer/src/calculators.ts';
import {recognitionCalculatorExecutionPorts} from './analyzer-recognition-calculator-execution.ts';
import {recognitionCalculatorSlot,recognitionFormulaVariableBranch} from './analyzer-recognition-calculators.ts';
import {boundAmountOutsideDomain,putRecognitionBoundValue} from './analyzer-recognition-execute.ts';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import {resolveRecognitionSavingsScheduleFixture} from './analyzer-recognition-native-calculators.ts';
import type {compileRecognitionPlan,SealedRecognitionPlan} from './analyzer-recognition-plan.ts';
import {bindRecognitionScalar} from './analyzer-recognition-reference.ts';
import {syntheticConsumersDigest} from './analyzer-recognition-exact-output-registry.ts';
import {isIssuedRecognitionSectionChain,liveExactConsumerChain,exactChainAuthority,recheckExactChainRoot,isOperatorExactChain} from './analyzer-recognition-section-chain.ts';
import type {RecognitionSectionChain} from './analyzer-recognition-section-chain.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

const maximumInput=String(calculatorMoneyInputMaximumMinor);
const scalarEncoding=(value:unknown,role:string):value is string=>typeof value==='string'&&
 ((role==='monthly_money'||role==='percent')?/^(?:0|-?[1-9][0-9]*)$(?![\s\S])/u:/^(?:0|[1-9][0-9]*)$(?![\s\S])/u).test(value);


type Compile=Parameters<typeof compileRecognitionPlan>[1];
type Run=RecognitionPlanPorts;
type Plan=SealedRecognitionPlan;
type Bound=Parameters<Run['materialize']>[1];
type Fact=Parameters<Run['verifyOutput']>[0];
type Source=Parameters<Run['invoke']>[2];
type Checked={inputDigest:string;sourceReceipts:string[]};
type MaterializedValue={value:JsonValue;unavailable?:never}|{value?:never;unavailable:typeof boundAmountOutsideDomain};
type Ports=Pick<Compile,'verifyNode'|'verifyBinding'>&Pick<Run,'verifyResultBinding'|'materialize'|'validateMaterialized'|
 'invoke'|'verifyResult'|'verifyOutput'|'verifyIndependentOutput'>;

/** Optional C09 adapter for a fully issued C04 graph only. Never resolves
 * text, history, tables or prior chat. The request owner retains lease, current
 * guard and publication. Native outputs must match the materialized input and
 * the complete ordered upstream receipt set, not just planDigest or step ID. */
export function recognitionSectionChainPorts(witness:RecognitionSectionChain):Ports{
 const typed=liveExactConsumerChain(witness),current=()=>typed?liveExactConsumerChain(witness):isIssuedRecognitionSectionChain(witness);
 if(!current())throw new TypeError('ANALYZER_UNISSUED_SECTION_CHAIN');
 const live=(f:Parameters<Compile['current']>[0])=>current()&&
  witness.source.frame.requestId===f.requestId&&witness.source.frame.basisDigest===f.basisDigest&&witness.source.frame.sourceDigest===f.sourceDigest;
 const links=witness.links,bindings=links.map(l=>l.binding);
 const eligible=new WeakSet<Plan>();
 const valid=(plan:Plan)=>{
  if(!live(plan))return false;
  if(!eligible.has(plan)){
   if(!same(plan.nodes,witness.nodes)||!same(plan.bindings,bindings)||
    !same(plan.plan.outputs,witness.nodes.map(n=>({ref:n.id,output:recognitionResultKey}))))return false;
   eligible.add(plan);
  }return true;
 };
 const find=(edge:Parameters<Run['materialize']>[0])=>links.find(l=>same(l.binding,edge));
 const facts=new WeakMap<Plan,Map<string,Map<string,Fact>>>();
 const inputs=new WeakMap<Plan,Map<string,Checked>>();
 const used=new WeakMap<Bound,{plan:Plan;edges:Map<string,MaterializedValue>}>();
 const id=(s:Parameters<Run['materialize']>[0])=>recognitionDigest(s);
 const admittedValue=(r:Bound,edge:Parameters<Run['materialize']>[0],plan:Plan)=>{
  const record=used.get(r);
  return record?.plan===plan?record.edges.get(id(edge)):undefined;
 };
 function record(plan:Plan,stepId:string,factKey:string,fact:Fact){
  let map=facts.get(plan);if(!map)facts.set(plan,map=new Map());
  let inner=map.get(stepId);if(!inner)map.set(stepId,inner=new Map());inner.set(factKey,fact);
 }
 const native=recognitionCalculatorExecutionPorts(resolveRecognitionSavingsScheduleFixture,{witness,permit:(step,sources,plan,_outputs)=>{
  if(!valid(plan)||typed&&(step.id!=='t2'||sources.length!==1||_outputs.size!==1||!_outputs.has(recognitionResultKey)))return false;
  const input=inputs.get(plan)?.get(String(step.id));
  if(!input||input.inputDigest!==recognitionDigest(step)||!same(input.sourceReceipts,sources.map(s=>recognitionDigest(s.receipt))))return false;
  const formula=witness.nodes.some(node=>node.id===step.id&&node.operation==='financial_expression');
  if(formula)return sources.every(source=>source.binding.consumer===step.id&&
   find(source.binding)?.destination==='formula.variables.value'&&admittedValue(source.receipt,source.binding,plan)?.value!==undefined);
  return sources.length===1&&admittedValue(sources[0]!.receipt,sources[0]!.binding,plan)?.value!==undefined&&
   !!find(sources[0]!.binding)&&sources[0]!.binding.consumer===step.id;
 }},undefined,undefined,typed?witness:undefined);
 function bindingValue(...[edge,r,execution,plan,budget]:Parameters<Run['verifyResultBinding']>):MaterializedValue|null{
  const l=find(edge),original=facts.get(plan)?.get(edge.producer)?.get(edge.output);
  if(!valid(plan)||!l||!original||r.quality!=='exact'||!r.referenceEligible||r.producer!==edge.producer||r.output!==edge.output||
   r.basisDigest!==plan.basisDigest||execution.key!==recognitionExecutionKey(witness.nodes[l.consumerIndex]!))return null;
  const {producer:_p,output:_o,basisDigest:_b,...rest}=r;if(!same(original,rest))return null;
  const formula=l.formulaUnit,path=l.binding.path.slice(1);
  const node=witness.nodes[l.consumerIndex]!,variables=node.parameters?.['formula.variables'];
  const bindingUnit=Array.isArray(variables)&&typeof path[1]==='number'&&
   (variables[path[1]] as JsonObject|undefined)?.['formula.variables.unit'];
  if(formula&&bindingUnit!==formula)return null;
  const slot=recognitionCalculatorSlot(execution.key,'registered',path,budget,
   recognitionFormulaVariableBranch(formula))?.slot;
  // Validate this separately before a possible out-of-domain receipt; an
  // unknown role, tampered proof or incompatible unit is never local absence.
  if(slot?.role!==l.destination||(!formula&&(slot.type!=='money'||slot.unit!=='RUB'))||
    r.type!==l.output.type||r.role!==l.output.role||r.provenance.unit!==l.output.unit||!scalarEncoding(r.value,l.output.role))return null;
  const magnitude=r.value.replace(/^-/u,'');
  if(l.output.type==='money'&&(magnitude.length>maximumInput.length||magnitude.length===maximumInput.length&&magnitude>maximumInput))
   return {unavailable:boundAmountOutsideDomain} as const;
  const shared={snapshot:plan.basisDigest,accessRevision:String(plan.basis.accessRevision)};
  const result=bindRecognitionScalar({...shared,verified:true,success:true,accessible:true,knownOutputType:true,
   scope:plan.sourceDigest,producer:edge.producer,output:edge.output,normalizedValue:r.value,
   dimension:l.output.type==='money'?'money':l.output.type==='percent'?'percentage':'integer',role:r.role,
   ...(formula==='percent'?{basis:'dimensionless_ratio'}:{}),
   flow:l.output.flow,...(l.output.unit==='RUB'?{currency:'RUB'}:{unit:l.output.unit}),actual:false},
   {...shared,sourceScope:plan.sourceDigest,occurrence:edge.consumer,executionKey:execution.key,variant:'registered',
    path,branchResolved:true,hypothesis:true,flow:l.flow,slotFlowProved:true,...(formula==='percent'?{basis:'dimensionless_ratio'}:{}),...(formula?{explicitFormulaVariable:formula}:{})},
   {producer:edge.producer,output:edge.output,consumer:edge.consumer,uniqueBinding:true,explicitBinding:true,
    provenanceCompatible:true,explicitHypotheticalAssignment:true},budget);
  return result.status==='admit_materialization'?{value:formula?result.legacyValue:result.normalizedValue}:null;
 }
 return {...native,
  async verifyNode(n,d,f,b){return live(f)&&(!typed||n.id!=='t1'||recheckExactChainRoot(witness,b))&&d.adapter==='calculator'&&d.key===recognitionExecutionKey(n)&&witness.nodes.some(node=>same(n,node));},
  async verifyBinding(e,o,c,f){const l=find(e);
   return live(f)&&!!l&&o.reference===true&&o.type===l.output.type&&o.role===l.output.role&&o.key===l.output.wire&&
    c.key===recognitionExecutionKey(witness.nodes[l.consumerIndex]!);},
  async verifyResultBinding(...args){const [edge,r,_d,plan]=args,value=bindingValue(...args);if(!value)return false;
   let seen=used.get(r);if(!seen)used.set(r,seen={plan,edges:new Map()});if(seen.plan!==plan)return false;
   seen.edges.set(id(edge),value);return true;},
  async materialize(edge,r,d,plan){
   const link=find(edge),value=admittedValue(r,edge,plan);
   if(!valid(plan)||!value||!link||d.key!==recognitionExecutionKey(witness.nodes[link.consumerIndex]!))
    throw new TypeError('ANALYZER_SECTION_CHAIN_UNPROVED');
   return {...value,basisDigest:plan.basisDigest,receiptDigest:recognitionDigest(r)};},
  async validateMaterialized(step,execution,sources,plan){
   if(!valid(plan))return false;const sealed=plan.plan.steps.find(s=>s.id===step.id);
   if(!sealed||execution.key!==step.operation)return false;
   const dest=links.filter(l=>l.binding.consumer===step.id);
   if(dest.length!==sources.length)return false;
   const expected=structuredClone(sealed);
   for(const [i,l] of dest.entries()){
    const s:Source[number]=sources[i]!;
    if(!same(s.binding,l.binding))return false;
    const materialized=admittedValue(s.receipt,l.binding,plan);
    if(!materialized||materialized.value===undefined)return false;
    putRecognitionBoundValue(expected,l.binding.path,materialized.value);
   }
   if(!same(step,expected))return false;
   if(!inputs.has(plan))inputs.set(plan,new Map());
   inputs.get(plan)!.set(String(step.id),{inputDigest:recognitionDigest(step),sourceReceipts:sources.map(s=>recognitionDigest(s.receipt))});return true;
  },
  async verifyOutput(f,d,r,e,p,budget){
   if(!valid(p)||!await native.verifyOutput(f,d,r,e,p,budget))return false;
   if(d.key===recognitionResultKey)return !f.referenceEligible;
   const l=links.find(l=>l.binding.producer===r.stepId&&l.output.wire===d.key),input=inputs.get(p)?.get(r.stepId),v=f.provenance;
   if(!l||!input||r.status!=='ok'||f.quality!=='exact'||!f.referenceEligible||f.type!==l.output.type||f.role!==l.output.role||
    typed&&(isOperatorExactChain(witness)?v.stagedExactManifest!==syntheticConsumersDigest||v.stagedExactAuthority!==exactChainAuthority(witness):v.syntheticExactManifest!==syntheticConsumersDigest||v.syntheticExactAuthority!==exactChainAuthority(witness))||!scalarEncoding(f.value,l.output.role)||v.owner!==l.output.owner||v.variant!=='registered'||
    v.unit!==l.output.unit||v.encoding!==l.output.encoding||v.locator!==l.output.locator||v.stepId!==r.stepId||
    v.planDigest!==p.planDigest||v.registryHash!==p.registryHash||v.basisDigest!==p.basisDigest||v.inputDigest!==input.inputDigest||
    !same(v.sourceReceipts,input.sourceReceipts))return false;
   record(p,r.stepId,d.key,f);return true;
  },
 };
}
