import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {calculatorRublesMinor,type CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindApplicationCausalUnion,applicationCausalUnionCurrent} from './analyzer-recognition-application-causal-source.ts';
import {recognitionCalculatorExecutionPorts} from './analyzer-recognition-calculator-execution.ts';
import {causalSourceRootPins,causalSourceUnionMatchesNativeProducers,collectCausalRootRecipes,isCurrentCausalSourceUnion,verifyCausalSourceUnion} from './analyzer-recognition-causal-source-union.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {recognitionNativePublicText} from './analyzer-recognition-display-policy.ts';
import {recognitionExpenseCalculation} from './analyzer-recognition-exact-expense-calculation.ts';
import {executeRecognitionPlan,type RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {compileRecognitionPlan,recognitionStepDescriptor,type RecognitionExecution,type SealedRecognitionPlan} from './analyzer-recognition-plan.ts';
import {isRecognitionPeriodMinor} from './analyzer-recognition-period-comparison-policy.ts';
import {recognitionLedgerSumLabels} from './analyzer-recognition-read-contract.ts';
import {bindRecognitionScalar} from './analyzer-recognition-reference.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
import type {OperatorStatementArchive} from './analyzer-statement-source-archive.ts';
const total='report.total';
type Receipt=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Reference=Parameters<RecognitionPlanPorts['verifyResultBinding']>[1];
type Fact=Parameters<RecognitionPlanPorts['verifyOutput']>[0];
const refused=()=>{throw new TypeError('CAUSAL_SOURCE_EXECUTION_UNPROVED');};
/** The new stock /11 C09 adapter. Source union builds actual native ledger
 * observations once per distinct query, verifies independent physical and
 * causal manifests, then emits only registered exact roots on that same Plan.
 * Hidden consumer is the existing native calculator, with one typed C04 edge
 * and a new materialization fence; no old reference issuer or preview reused. */
export async function executeApplicationCausalUnion(db:PoolClient,basis:JsonObject,source:RecognitionExtractionSource,
 archive:OperatorStatementArchive,binding:unknown,budget:RecognitionWorkBudget){
 const g=bindApplicationCausalUnion(source,basis,budget);if(!g||!applicationCausalUnionCurrent(g,basis))return null;
 const live=()=>applicationCausalUnionCurrent(g,basis);
 const {envelope}=await compileRecognitionPlan({...source.frame,basis,nodes:g.nodes,bindings:g.bindings},
  {...g.planProof,current:async()=>live()},budget);
 if(!envelope||envelope.blocked.length||envelope.pruned.length)return null;
 const recipes=collectCausalRootRecipes(envelope,budget);
 if(!recipes||recipes.length!==1||g.mode==='total'&&(envelope.plan.steps.length!==1||envelope.bindings.length)||g.mode!=='total'&&(envelope.plan.steps.length!==2||envelope.bindings.length!==1))return null;
 const recipe=recipes[0]!,rootStep=envelope.plan.steps.find(s=>s.id===recipe.stepId)!;
 const union=await verifyCausalSourceUnion(db,basis,source,envelope,archive,binding,budget);if(!union||!live()||union.evidence.roots.length!==1)return null;
 const root=union.evidence.roots[0]!,rootDescriptor=recognitionStepDescriptor(envelope,rootStep),native=recognitionCalculatorExecutionPorts();
 const policy=g.mode!=='total'?recognitionExpenseCalculation(g.mode):null,edge=envelope.bindings[0],consumer=edge&&envelope.plan.steps.find(s=>s.id===edge.consumer),destination=consumer&&recognitionStepDescriptor(envelope,consumer);
 if(policy&&(!edge||!consumer||!destination||!same(edge,g.bindings[0])||edge.producer!==recipe.stepId||edge.output!==total||
  !same(edge.path,['inputs',policy.slot])||destination.key!==policy.key||destination.owner!==policy.mode||destination.adapter!=='calculator'||root.visible||recipe.range.bankId!==undefined||recipe.metric!=='expenses'))return null;
 const current=async(p:SealedRecognitionPlan)=>p===envelope&&live()&&await isCurrentCausalSourceUnion(db,union,source,envelope,basis);
 let claimed=false,rootReceipt:Receipt|undefined,rootFact:Reference|undefined,nativeFact:Fact|undefined,sourceReceipt:Reference|undefined;
 const admitted=new WeakSet<Reference>(),used=new WeakSet<Reference>();
 const matches=async(e:typeof edge,r:Reference,d:RecognitionExecution,p:SealedRecognitionPlan,work:RecognitionWorkBudget)=>{
  if(!policy||!edge||!destination||!same(e,edge)||d!==destination||!rootFact||!same(r,rootFact)||!await current(p)||
   !r.referenceEligible||r.quality!=='exact'||r.output!==total||!isRecognitionPeriodMinor(r.value)||r.value.startsWith('-')||g.mode==='loan'&&r.value==='0'||
   !await causalSourceUnionMatchesNativeProducers(db,union,[r],source,p,basis,work))return null;
  const frame={snapshot:p.basisDigest,accessRevision:String(p.basis.accessRevision)},scope='known_workspace_accounts';
  const accepted=bindRecognitionScalar({...frame,verified:true,success:true,accessible:true,knownOutputType:true,scope,producer:edge.producer,output:total,normalizedValue:r.value,
   dimension:'money',role:r.role,flow:'period_total',currency:'RUB',actual:true},{...frame,sourceScope:scope,occurrence:edge.consumer,executionKey:policy.key,variant:'registered',path:[policy.slot],
   branchResolved:true,hypothesis:true,flow:'once_amount',slotFlowProved:true},{producer:edge.producer,output:total,consumer:edge.consumer,uniqueBinding:true,explicitBinding:true,
   provenanceCompatible:true,explicitHypotheticalAssignment:true},work);
  if(accepted.status!=='admit_materialization'||typeof accepted.normalizedValue!=='string'||typeof accepted.legacyValue!=='string')return null;
  try{return calculatorRublesMinor(accepted.legacyValue)===accepted.normalizedValue?accepted.normalizedValue:null;}catch(e){if(e instanceof TypeError&&e.message==='CALCULATOR_INPUT_INVALID')return null;throw e;}
 };
 const accepts:RecognitionPlanPorts['validateMaterialized']=async(step,d,links,p,work)=>{
  if(!claimed||!await current(p))return false;
  if(d===rootDescriptor)return links.length===0&&same(step,rootStep);
  const link=links.length===1?links[0]:undefined;
  if(!policy||!consumer||!link||!used.has(link.receipt)||d!==destination)return false;
  const value=await matches(link.binding,link.receipt,d,p,work);
  return value!==null&&same(step,{...consumer,inputs:{...(consumer.inputs as JsonObject),[policy.slot]:value}});
 };
 const run=await executeRecognitionPlan(envelope,{current,claimExecution:async p=>{if(claimed||!await current(p))return false;claimed=true;return true;},
  verifyResultBinding:async(e,r,d,p,w)=>{if(await matches(e,r,d,p,w)===null)return false;admitted.add(r);return true;},
  materialize:async(e,r,d,p,w)=>{if(!admitted.has(r)||used.has(r))return refused();const value=await matches(e,r,d,p,w);if(value===null)return refused();used.add(r);return {value,basisDigest:p.basisDigest,receiptDigest:recognitionDigest(r)};},
  validateMaterialized:accepts,
  async invoke(step,d,links,p,w){
   if(!await accepts(step,d,links,p,w))return refused();
   if(d===rootDescriptor){
    if(rootReceipt||!live())return refused();const pins=await causalSourceRootPins(db,union,recipe.stepId,source,p,basis);if(!pins)return refused();
    const period={start:recipe.range.from,end:new Date(Date.parse(recipe.range.through)+86400000).toISOString().slice(0,10)};
    rootReceipt=freezeRecognitionValue({stepId:recipe.stepId,executionKey:d.key,basisDigest:p.basisDigest,status:'ok',outputs:{[total]:{
     quality:'exact',type:'money',role:'money',referenceEligible:!!policy,value:root.sum,provenance:{...pins,owner:'ledger',flow:'period_total',source:'workspace_ledger',scope:'known_workspace_accounts',unit:'RUB',encoding:'minor_integer_string',
      metric:recipe.metric,period,...(recipe.range.bankId?{bankId:recipe.range.bankId}:{}),basisDigest:p.basisDigest,planDigest:p.planDigest,registryHash:p.registryHash,stepId:recipe.stepId,
      dataRevision:basis.dataRevision!,accessRevision:basis.accessRevision!,inputDigest:recognitionDigest(rootStep),queryDigest:root.queryDigest,dependencyDigest:root.retirementDigest,
      totalAnalysis:{statistic:'sum',unit:'money',sum:root.sum,count:root.count}}}}});return rootReceipt;
   }
   if(!policy||sourceReceipt||links.length!==1)return refused();sourceReceipt=links[0]!.receipt;
   return native.invoke(step,d,links,p,w);
  },
  async verifyResult(r,step,d,p,w){if(!await current(p))return false;return d===rootDescriptor?same(step,rootStep)&&same(r,rootReceipt):d===destination&&await native.verifyResult(r,step,d,p,w);},
  async verifyOutput(f,o,r,d,p,w){
   if(!await current(p)||f.quality!=='exact'||r.status!=='ok')return false;
   if(d===rootDescriptor){
    if(rootFact||o.key!==total||!same(r,rootReceipt)||f!==r.outputs[total])return false;
    rootFact=freezeRecognitionValue({...f,producer:recipe.stepId,output:total,basisDigest:p.basisDigest});return await causalSourceUnionMatchesNativeProducers(db,union,[rootFact],source,p,basis,w);
   }
   if(nativeFact||!sourceReceipt||d!==destination||o.key!==recognitionResultKey||f.referenceEligible||!same(f.provenance.sourceReceipts,[recognitionDigest(sourceReceipt)])||!await native.verifyOutput(f,o,r,d,p,w))return false;
   nativeFact=f;return true;
  },verifyIndependentOutput:async()=>false,classifyError:async()=>'global'},budget);
 const boundRoot=rootFact as Reference|undefined;
 if(!await current(envelope)||!boundRoot||!await causalSourceUnionMatchesNativeProducers(db,union,[boundRoot],source,envelope,basis,budget)||
  run.status!=='ok'||!same(run.metrics,{invocations:envelope.plan.steps.length,materializations:envelope.bindings.length})||run.outputs.length!==1||run.outputs[0]?.outputs.length!==1)return null;
 const visible=run.outputs[0]!.outputs[0]!.fact;
 if(visible.quality!=='exact'||visible.referenceEligible)return null;
 let text:string;
 if(g.mode==='total'){
  if(!same(visible,boundRoot))return null;
  text=`${recognitionLedgerSumLabels[recipe.metric]} за ${recipe.range.from} – ${recipe.range.through}: ${factDisplay(root.sum,'money')}. По сверенным выпискам и необходимым связанным источникам.`;
 }else{
  if(!policy||!nativeFact||!sourceReceipt||!same(visible,{...(nativeFact as Fact),producer:edge!.consumer,output:recognitionResultKey,basisDigest:envelope.basisDigest}))return null;
  const c=recognitionNativeCalculator(policy.mode);
  if(!c||visible.provenance.owner!==policy.mode||visible.provenance.locator!=='native_result'||visible.type!=='display_result'||visible.role!=='display'||
   !visible.value||typeof visible.value!=='object'||Array.isArray(visible.value)||(visible.value as JsonObject).kind!==policy.mode)return null;
  text=`Основа расчёта: чистые расходы за ${recipe.range.from} – ${recipe.range.through}: ${factDisplay(root.sum,'money')}, сверены вместе с необходимыми связанными источниками. `+
   recognitionNativePublicText(c,visible.value as unknown as CalculatorResult);
 }
 return freezeRecognitionValue({text,projection:{mode:g.mode,visible:visible.value,ledgerSource:{metric:recipe.metric,from:recipe.range.from,through:recipe.range.through,sum:root.sum}},
  proof:{version:'cashneuro-application-causal-union-publication/1',sourceUnion:union.evidence,rootReceiptDigest:recognitionDigest(boundRoot),visibleReceiptDigest:recognitionDigest(visible)},
  transactions:union.transactions,statementFiles:union.statementFiles});
}
