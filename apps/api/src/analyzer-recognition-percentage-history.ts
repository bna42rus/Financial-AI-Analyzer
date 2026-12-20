import {isDeepStrictEqual as same} from 'node:util';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionExecutionKey,recognitionLeafSignature,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {invokeRecognitionCalculatorDisplay,recognitionCalculatorSlot} from './analyzer-recognition-calculators.ts';
import type {RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {recognitionStepDescriptor} from './analyzer-recognition-plan.ts';
import type {compileRecognitionPlan,RecognitionBinding,RecognitionExecution,SealedRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {bindRecognitionScalar} from './analyzer-recognition-reference.ts';
import {isRecognitionCheckpoint,recognitionCheckpointVersion,recognitionPercentageEditVersion,recognitionPercentageHistoryVersion} from './analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';
import type {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import type {NextRecognitionPublicationReply,NextRecognitionStaged} from './analyzer-next-store.ts';
import {isAuthenticatedRecognitionPublication} from './analyzer-recognition-publication-reader.ts';
import type {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {matchesCurrentRecognitionNativeParentBasis} from './analyzer-recognition-native-view-parent.ts';
import {exactRecognitionPercentageReply,recognitionPercentageShare} from './analyzer-recognition-percentage-edit.ts';

type Prior=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;
type PlanProof=Parameters<typeof compileRecognitionPlan>[1];
type Receipt=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Value=Parameters<RecognitionPlanPorts['verifyOutput']>[0];
type BoundValue=Parameters<RecognitionPlanPorts['materialize']>[1];
type Obligation=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
const noModel=recognitionDigest(null), hidden='_ctx1', consumer='percentage-share-difference', counter='formula.operandB', priorSlot='formula.operandA';
export const historyOutput='history.value';
const priorLeaf={action:'read',subject:'report',operation:'history_pin'} as const;
const leaf=recognitionLeafSignature('custom_formula_money'), key=recognitionExecutionKey(leaf), priorKey=recognitionExecutionKey(priorLeaf);
const operand=String.raw`(?<deduction>[0-9][0-9 \u00a0\u202f]{0,20}(?:[.,][0-9]{1,2})?[ \t\u00a0\u202f]*(?:рубл(?:ь|я|ей)|руб\.?|₽))`;
const from=String.raw`(?<source>(?:от|из)[ \t\u00a0\u202f]+(?:(?:предыдущего|полученного)[ \t\u00a0\u202f]+)?результата)`;
const subtract=String.raw`(?<method>вычти(?:те)?|отними(?:те)?)`;
const ws=String.raw`[ \t\u00a0\u202f]+`;
const patterns=[new RegExp(String.raw`^${from}${ws}${subtract}${ws}${operand}[.?!]?$(?![\s\S])`,'idu'),
 new RegExp(String.raw`^${subtract}${ws}${operand}${ws}${from}[.?!]?$(?![\s\S])`,'idu')];
const syntax=(text:string)=>text.length>140?null:patterns.map(re=>re.exec(text)).find(x=>x!==null)??null;
export const potentialRecognitionPercentageHistory=(text:string)=>!!syntax(text);
const obj=(x:unknown):x is JsonObject=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x:unknown,keys:readonly string[]):x is JsonObject=>obj(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const whole=(x:unknown):x is string=>typeof x==='string'&&/^(?:0|[1-9][0-9]{0,19})$/u.test(x);

export function percentageHistoryPin(basis:JsonObject){
 const pin={version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac};
 return basis.depositEdit===recognitionPercentageHistoryVersion&&basis.certificate===noModel&&isRecognitionCheckpoint(pin)?pin:null;
}
const issuedHistoryParents=new WeakSet<object>();
export function currentRecognitionPercentageHistoryParent(prior:Prior,pin:RecognitionCheckpoint,basis:JsonObject,budget:RecognitionWorkBudget){
 const {depositEdit,...plain}=basis;
 if(!isAuthenticatedRecognitionPublication(prior)||depositEdit!==recognitionPercentageHistoryVersion||!same(percentageHistoryPin(basis),pin)||
  prior.expected.depositEdit!==recognitionPercentageEditVersion||!matchesCurrentRecognitionNativeParentBasis(prior,pin,plain,false,true)||
  !exact(prior.stored,['reply','staged'])||prior.stored.reply.id!==pin.head)return null;
 // A typed share must have been issued with the previous execution. Never
 // infer it by selecting a value from the display DTO or unmarked old plans.
 const parent=exactRecognitionPercentageReply(prior.stored.staged,prior.stored.reply,prior.recordedBasis,prior.recordedBasisDigest,budget);
 if(!parent?.share)return null;
 const proof=freezeRecognitionValue({pin,planDigest:parent.planDigest,share:parent.share,parentBasis:prior.recordedBasisDigest});
 issuedHistoryParents.add(proof);return proof;
}
type Parent=NonNullable<ReturnType<typeof currentRecognitionPercentageHistoryParent>>;
function nodes(minor:string):readonly [VerifiedRecognitionNode,VerifiedRecognitionNode]{
 return [{id:hidden,...priorLeaf,internal:true,visible:false,proof:'true',requestedOutputs:[historyOutput]},
  {id:consumer,...leaf,visible:true,variant:'registered',proof:'true',parameters:{'formula.name':'Разница','formula.operation':'difference',
   [priorSlot]:{ref:hidden,output:historyOutput},[counter]:minor},requestedOutputs:[recognitionResultKey]}];
}
function steps(pair:ReturnType<typeof nodes>):readonly [JsonObject,JsonObject]{
 return [{id:hidden,action:'read',source:priorKey},{id:consumer,action:'compute',operation:key,inputs:pair[1].parameters!}];
}
const bindingFor=(parent:Parent):RecognitionBinding=>({consumer,producer:hidden,output:historyOutput,path:['inputs',priorSlot],
 proof:{version:recognitionPercentageHistoryVersion,parentPlanDigest:parent.planDigest,sourceFactDigest:parent.share.factDigest,role:'money',unit:'RUB'}});
const active=new WeakMap<object,Readonly<{source:RecognitionExtractionSource;parent:Parent;deduction:string;basis:JsonObject}>>();
export type RecognitionHistoryDifference=NonNullable<ReturnType<typeof prepareRecognitionPercentageHistory>>;
export function prepareRecognitionPercentageHistory(source:RecognitionExtractionSource,basis:JsonObject,parent:Parent,budget:RecognitionWorkBudget){
 try{
  if(!issuedHistoryParents.has(parent)||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    !same(percentageHistoryPin(basis),parent.pin)||source.frame.requestId===parent.pin.head||source.evidence.syntax.length||
    source.evidence.incomplete.length||source.evidence.lexical.some(l=>l.kind==='entity'||l.quoted))return null;
  const m=syntax(source.evidence.text)?.indices?.groups;
  if(!m?.deduction||!m.source||!m.method)return null;
  budget.tick(source.evidence.lexical.length+source.evidence.text.length);
  if(!source.evidence.lexical.some(l=>l.kind==='operation'&&l.key==='subtract'&&l.start===m.method![0]&&l.end===m.method![1]&&!l.quoted))return null;
  const [start,end]=m.deduction;
  const literal=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:key,variant:'registered',
   path:[counter],mode:'hypothesis'},budget,{start,end});
  if(literal.status!=='scalar_proposal'||literal.sourceUnit!=='RUB'||literal.slotUnit!=='RUB'||!whole(literal.normalizedValue))return null;
  const pair=nodes(literal.normalizedValue),node=pair[1],binding=bindingFor(parent);
  // Semantic/9 expressly allows hN but rejects the compiler-only _ctx
  // namespace. Only the exact authenticated C04 grant below maps this local
  // h1/share occurrence to the hidden Plan node and history.value pin.
  const sourceRef={ref:'h1',output:recognitionPercentageShare};
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{id:node.id,...leaf,parameters:{...node.parameters,[priorSlot]:sourceRef}}]}));
  const obligation=(id:string,[start,end]:[number,number],kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],v:JsonValue,unit:string|null):Obligation=>
   ({id,start,end,atom:{branch:consumer,owner:'custom_formula_money',kind,path,normalized:v,role:id,unit,polarity:'positive',scope:'hypothetical'}});
  const proof=freezeRecognitionValue({status:'proven' as const,mode:'percentage_history_difference' as const,frame:{...source.frame},node,
   nodes:pair,binding,semantic,expectedTask:semantic.tasks[0]!,obligations:[
    obligation('difference',m.method,'operation',['parameters','formula.operation'],'difference',null),
    obligation(counter,m.deduction,'parameter',['parameters',counter],literal.normalizedValue,'RUB'),
    obligation('previous_percentage_share',m.source,'reference',['parameters',priorSlot],sourceRef,'RUB')],
   parent:{pin:parent.pin,planDigest:parent.planDigest,factDigest:parent.share.factDigest}});
  active.set(proof,{source,parent,deduction:literal.normalizedValue,basis});return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
export const recognitionPercentageHistoryLive=(p:RecognitionHistoryDifference,source:RecognitionExtractionSource)=>
 active.get(p)?.source===source&&isIssuedRecognitionExtractionSource(source);

type Ports=Pick<PlanProof,'verifyNode'|'verifyBinding'>&Pick<RecognitionPlanPorts,'invoke'|'verifyResult'|'verifyOutput'|
 'verifyIndependentOutput'|'validateMaterialized'|'verifyResultBinding'|'materialize'>;
const hiddenDescriptor=(d:RecognitionExecution)=>d.internal&&d.key===priorKey&&d.adapter==='authorized_history_pin';
const formulaDescriptor=(d:RecognitionExecution)=>!d.internal&&d.key===key&&d.owner==='custom_formula_money'&&d.adapter==='calculator';
export function recognitionPercentageHistoryPorts(proof:RecognitionHistoryDifference):Ports{
 const authority=active.get(proof);
 if(!authority||!recognitionPercentageHistoryLive(proof,authority.source))throw new TypeError('ANALYZER_UNISSUED_HISTORY_DIFFERENCE');
 const {source,parent,basis,deduction}=authority,issued=new WeakMap<SealedRecognitionPlan,Map<string,Receipt>>(),checked=new WeakMap<Receipt,SealedRecognitionPlan>();
 const live=(f:RecognitionSourceFrame)=>recognitionPercentageHistoryLive(proof,source)&&f.requestId===proof.frame.requestId&&
  f.basisDigest===proof.frame.basisDigest&&f.sourceDigest===proof.frame.sourceDigest;
 const scope=(plan:SealedRecognitionPlan)=>live(plan)&&same(plan.nodes,proof.nodes)&&same(plan.bindings,[proof.binding])&&
  same(plan.visibleRoots,[consumer])&&same(plan.plan,{steps:steps(proof.nodes),outputs:[{ref:consumer,output:recognitionResultKey}]});
 const original=(plan:SealedRecognitionPlan,id:string)=>plan.plan.steps.find(row=>row.id===id);
 const capsule:Value=freezeRecognitionValue({quality:'exact',type:'typed_historical_pin',role:'money',referenceEligible:true,
  value:{kind:'exact_percentage_share',minor:parent.share.value,unit:'RUB'},provenance:{parentPlanDigest:parent.planDigest,
   parentBasis:parent.parentBasis,sourceFactDigest:parent.share.factDigest,owner:'percentage',key:recognitionPercentageShare,unit:'RUB'}});
 const materialized=(plan:SealedRecognitionPlan)=>{
  const raw=original(plan,consumer);
  return raw?{...raw,inputs:{...(raw.inputs as JsonObject),[priorSlot]:parent.share.value}}:null;
 };
 const bindingOK=(b:RecognitionBinding,r:BoundValue,d:RecognitionExecution,plan:SealedRecognitionPlan)=>scope(plan)&&
  formulaDescriptor(d)&&same(b,proof.binding)&&same(r,{...capsule,producer:hidden,output:historyOutput,basisDigest:plan.basisDigest})&&
  issued.get(plan)?.get(hidden)?.outputs[historyOutput]===capsule;
 return {
  async verifyNode(node,d,frame){return live(frame)&&(hiddenDescriptor(d)&&same(node,proof.nodes[0])||formulaDescriptor(d)&&same(node,proof.nodes[1]));},
  async verifyBinding(b,descriptor,d,frame){return live(frame)&&same(b,proof.binding)&&formulaDescriptor(d)&&
   descriptor.key===historyOutput&&descriptor.type==='typed_historical_pin'&&descriptor.reference==='conditional';},
  async verifyResultBinding(b,r,d,plan){return bindingOK(b,r,d,plan);},
  async materialize(b,r,d,plan,budget){
   if(!bindingOK(b,r,d,plan))throw new TypeError('ANALYZER_HISTORY_PIN_REJECTED');
   const r0=bindRecognitionScalar({producer:hidden,output:historyOutput,verified:true,success:true,accessible:true,knownOutputType:true,
    snapshot:plan.basisDigest,accessRevision:String(basis.accessRevision),scope:proof.frame.basisDigest,
    dimension:'money',currency:'RUB',role:'money',flow:'once_amount',normalizedValue:parent.share.value},
    {snapshot:plan.basisDigest,accessRevision:String(basis.accessRevision),sourceScope:proof.frame.basisDigest,
     occurrence:consumer,executionKey:key,variant:'registered',path:[priorSlot],branchResolved:true,hypothesis:true,flow:'once_amount',slotFlowProved:true},
    {producer:hidden,output:historyOutput,consumer,uniqueBinding:true,explicitBinding:true,provenanceCompatible:true,explicitHypotheticalAssignment:true},budget);
   if(r0.status!=='admit_materialization'||r0.normalizedValue!==parent.share.value)throw new TypeError('ANALYZER_HISTORY_PIN_REJECTED');
   return {basisDigest:plan.basisDigest,receiptDigest:recognitionDigest(r),value:r0.normalizedValue};
  },
  async validateMaterialized(step,d,sources,plan){
   if(!scope(plan))return false;
   if(hiddenDescriptor(d))return sources.length===0&&same(step,original(plan,hidden));
   return formulaDescriptor(d)&&sources.length===1&&bindingOK(sources[0]!.binding,sources[0]!.receipt,d,plan)&&same(step,materialized(plan));
  },
  async invoke(step,d,sources,plan,budget){
   if(!scope(plan)||typeof step.id!=='string'||issued.get(plan)?.has(step.id))throw new TypeError('ANALYZER_HISTORY_PORT_REJECTED');
   const rows=issued.get(plan)??new Map<string,Receipt>();let result:Receipt;
   if(hiddenDescriptor(d)&&sources.length===0&&same(step,original(plan,hidden))){
    result={stepId:hidden,basisDigest:plan.basisDigest,status:'ok',executionKey:priorKey,outputs:{[historyOutput]:capsule}};
   }else if(formulaDescriptor(d)&&sources.length===1&&bindingOK(sources[0]!.binding,sources[0]!.receipt,d,plan)&&same(step,materialized(plan))){
    const {result:calculated,text}=invokeRecognitionCalculatorDisplay(key,'registered',step.inputs as JsonObject,budget);
    const v=factFor(calculated,text,proof.frame.basisDigest,plan.planDigest,step,parent);
    result={stepId:consumer,basisDigest:plan.basisDigest,status:'ok',executionKey:key,outputs:{[recognitionResultKey]:v}};
   }else throw new TypeError('ANALYZER_HISTORY_PORT_REJECTED');
   const frozen=freezeRecognitionValue(result);rows.set(step.id,frozen);issued.set(plan,rows);return frozen;
  },
  async verifyResult(result,input,d,plan){
   if(!scope(plan)||!same(issued.get(plan)?.get(String(input.id)),result)||
     !(hiddenDescriptor(d)&&same(input,original(plan,hidden))||formulaDescriptor(d)&&same(input,materialized(plan))))return false;
   checked.set(result,plan);return true;
  },
  async verifyOutput(value,descriptor,result,d,plan){return scope(plan)&&checked.get(result)===plan&&
   (hiddenDescriptor(d)&&descriptor.key===historyOutput&&descriptor.type==='typed_historical_pin'&&same(value,capsule)||
   formulaDescriptor(d)&&descriptor.key===recognitionResultKey&&value.type==='display_result'&&!value.referenceEligible);},
  verifyIndependentOutput:async()=>false,
 };
}
function factFor(result:CalculatorResult,text:string,basisDigest:string,planDigest:string,material:JsonObject,parent:Parent):Value{
 return {quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:result as unknown as JsonObject,
  provenance:{locator:'native_result',owner:'custom_formula_money',basisDigest,planDigest,registryHash:recognitionWire.registryHash,
   renderedText:text,inputDigest:recognitionDigest(material),historyFactDigest:parent.share.factDigest}};
}
const amount=(p:JsonObject)=>p[counter];
export function exactRecognitionHistoryDifference(staged:NextRecognitionStaged,basisDigest:string,parent:Parent,budget:RecognitionWorkBudget){
 try{
  const entry=staged.outcomes[0],linked=entry?.nodes?.[1],p=linked?.parameters;
  const deduction=p&&amount(p);
  if(!whole(deduction))return null;
  const pair=nodes(deduction),graphSteps=steps(pair),plan=recognitionDigest({steps:graphSteps,outputs:[{ref:consumer,output:recognitionResultKey}]});
  const e=staged.execution,root=e?.outputs[0],value=root?.outputs[0]?.fact;
  if(!same(staged.outcomes,[{id:'request',status:'semantic_ready',nodes:pair}])||staged.planDigest!==plan||
   !exact(e,['status','outputs','nodeStates','metrics'])||e?.status!=='ok'||!same(e.metrics,{invocations:2,materializations:1})||
   !same(e.nodeStates,[[hidden,'ok'],[consumer,'ok']])||e.outputs.length!==1||
   !exact(root,['id','status','outputs'])||root?.id!==consumer||root.status!=='ok'||root.outputs.length!==1||
   root.outputs[0]?.key!==recognitionResultKey||value?.quality!=='exact')return null;
  const material={...graphSteps[1]!,inputs:{...(graphSteps[1]!.inputs as JsonObject),[priorSlot]:parent.share.value}};
  const calc=value.value,text=value.provenance.renderedText;
  const a=recognitionCalculatorSlot(key,'registered',[priorSlot],budget)?.decode(parent.share.value);
  const b=recognitionCalculatorSlot(key,'registered',[counter],budget)?.decode(deduction);
  if(!exact(calc,['version','kind','input','title','metrics','rows','assumptions'])||calc.kind!=='custom_formula_money'||
   calc.version!=='cashneuro-scenario/1'||typeof a!=='string'||typeof b!=='string'||
   !same(calc.input,{kind:'custom_formula_money',formulaName:'Разница',formulaOperation:'difference',operandARubles:a,operandBRubles:b})||
   typeof text!=='string'||!text.trim()||text.length>100_000||!Array.isArray(calc.metrics)||calc.metrics.length!==1||
   !exact(calc.metrics[0],['metricId','value','label','unit'])||calc.metrics[0]!.metricId!=='formula_money'||calc.metrics[0]!.unit!=='money'||
   calc.metrics[0]!.value!==String(BigInt(parent.share.value)-BigInt(deduction)))return null;
  // The C09 execution produced the only native invocation and its renderer.
  // C10 verifies exact arithmetic and signed recipe/result bytes without
  // invoking the earlier calculator again or using a value from a DTO.
  const result=calc as unknown as CalculatorResult;
  if(!same(value,{...factFor(result,text,basisDigest,plan,material,parent),producer:consumer,output:recognitionResultKey,basisDigest}))return null;
  return {answer:{registryVersion,mode:'deterministic' as const,text,calculation:result},deduction};
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

export function exactRecognitionHistoryDifferenceReply(staged:NextRecognitionStaged,reply:NextRecognitionPublicationReply,basis:JsonObject,
 digest:string,parent:Parent,budget:RecognitionWorkBudget){
 if(!exact(reply,['id','answer','quota','result'])||
  !exact(reply.answer,['registryVersion','generation','revision','computedAt','mode','text','calculation'])||
  !same(reply.result,{version:recognitionCheckpointVersion,status:'ok',planDigest:staged.planDigest,replayed:false,
   asOfRevision:basis.dataRevision,historical:false,understandingCalls:0}))return false;
 const approved=exactRecognitionHistoryDifference(staged,digest,parent,budget);
 return !!approved&&same(reply.answer,{...approved.answer,generation:basis.generation,revision:basis.dataRevision,computedAt:basis.asOf});
}

export function historyDifferenceCannotRelease(p:RecognitionHistoryDifference,source:RecognitionExtractionSource,parent:Parent,staged:NextRecognitionStaged,
 answer:Answer,basisDigest:string,budget:RecognitionWorkBudget){
 const existing=active.get(p);
 if(!issuedHistoryParents.has(parent)||!existing||!recognitionPercentageHistoryLive(p,source)||!same(existing.parent,parent))return true;
 const allowed=exactRecognitionHistoryDifference(staged,basisDigest,parent,budget);
 return !allowed||allowed.deduction!==existing.deduction||!same(answer,allowed.answer);
}

export function percentageHistoryPreparedAnswer(p:RecognitionHistoryDifference,source:RecognitionExtractionSource,staged:NextRecognitionStaged,
 basisDigest:string,budget:RecognitionWorkBudget){
 const record=active.get(p);
 if(!record||!recognitionPercentageHistoryLive(p,source)||source.frame.basisDigest!==basisDigest)return null;
 const approved=exactRecognitionHistoryDifference(staged,basisDigest,record.parent,budget);
 return approved&&approved.deduction===record.deduction?approved.answer:null;
}
