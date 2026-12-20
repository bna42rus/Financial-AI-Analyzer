import {isDeepStrictEqual as same} from 'node:util';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {NextRecognitionStaged,NextRecognitionPublicationReply} from './analyzer-next-store.ts';
import {readRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import type {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,recognitionCheckpointVersion,recognitionPercentageEditVersion} from './analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {matchesCurrentRecognitionNativeParentBasis} from './analyzer-recognition-native-view-parent.ts';

const cap=()=>recognitionNativeCalculator('percentage')!;
const base='scenario.base', rate='scenario.percent', output=recognitionResultKey, noModel=recognitionDigest(null);
export const recognitionPercentageShare='percentage.share';
const typedOutputs=[output,recognitionPercentageShare] as const;
const object=(x:unknown):x is JsonObject=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x:unknown,keys:readonly string[])=>object(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const one=<T>(x:readonly T[]|undefined)=>Array.isArray(x)&&x.length===1?x[0] as T:undefined;
const space=String.raw`[ \t\u00a0\u202f]`, ratePart=String.raw`[0-9]{1,7}(?:[.,][0-9]{1,2})?`;
// The whole utterance claims one edit and names the *input base*. “From the
// result”, another amount/field, multiple clauses and implicit references do
// not mean this operation. No oracle phrases or case IDs are used.
const speech=new RegExp(String.raw`^${space}*(?:(?:а${space}+)?теперь|пересчитай(?:те)?|посчитай(?:те)?|рассчитай(?:те)?)${space}+(?<rate>${ratePart}${space}*%)${space}+(?<base>от${space}+(?:той${space}+же|этой${space}+же|прежней|исходной)${space}+(?:исходной${space}+)?(?:суммы|базы))${space}*[.?!]?${space}*$(?![\s\S])`,'idu');
const decoded=(text:string)=>text.length>140?null:speech.exec(text);
export const potentialRecognitionPercentageEdit=(text:string)=>!!decoded(text);
type Prior=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;

export function exactRecognitionPercentage(staged:NextRecognitionStaged,answer:Answer,basisDigest:string,budget:RecognitionWorkBudget){
 const native=cap(),branch=one(staged.outcomes),node=one(branch?.nodes),p=node?.parameters;
 const typed=same(node?.requestedOutputs,typedOutputs);
 const exec=staged.execution,root=one(exec?.outputs),selected=root?.outputs[0],fact=selected?.fact;
 if(!p||!exact(p,[base,rate])||!exact(branch,['id','status','nodes'])||branch?.id!=='request'||branch.status!=='semantic_ready'||
  !same(node,{id:'calculator',...native.leaf,visible:true,variant:native.variant,proof:'true',parameters:p,...(typed?{requestedOutputs:typedOutputs}:{})})||
  !exact(exec,['status','outputs','nodeStates','metrics'])||exec?.status!=='ok'||!same(exec.metrics,{invocations:1,materializations:0})||
  !same(exec.nodeStates,[[node!.id,'ok']])||!exact(root,['id','status','outputs'])||root?.status!=='ok'||root.id!==node!.id||root.outputs.length!==(typed?2:1)||
  !exact(selected,['key','fact'])||selected?.key!==output||fact?.quality!=='exact'||!object(fact.value))return null;
 const step={id:node!.id,action:native.leaf.action,operation:native.key,inputs:p};
 const digest=recognitionDigest({steps:[step],outputs:(typed?typedOutputs:[output]).map(key=>({ref:node!.id,output:key}))});
 const calculation=fact.value;
 if(staged.planDigest!==digest||answer.registryVersion!==registryVersion||answer.mode!=='deterministic'||
  typeof answer.text!=='string'||!answer.text.trim()||answer.text.length>100_000||
  !exact(calculation,['version','kind','input','title','metrics','rows','assumptions'])||
  calculation.version!=='cashneuro-scenario/1'||calculation.kind!=='percentage'||!same(calculation,answer.calculation)||
  !same(fact,{quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:calculation,
   producer:node!.id,output,basisDigest,provenance:{basisDigest,planDigest:digest,registryHash:recognitionWire.registryHash,
    stepId:node!.id,owner:native.owner,variant:native.variant,inputDigest:recognitionDigest(step),
    calculatorVersion:calculation.version,sourceReceipts:[],locator:'native_result'}}))return null;
 try{if(!same(calculation.input,readRecognitionStandaloneCalculatorInput(native.key,native.variant,p,budget)))return null;}
 catch(e){if(e instanceof TypeError||e instanceof RecognitionWorkLimit)return null;throw e;}
 let share:null|Readonly<{value:string;factDigest:string}>=null;
 if(typed){
  const checked=root.outputs[1],scalar=checked?.fact;
  const amount=Array.isArray(calculation.metrics)?calculation.metrics.find(x=>object(x)&&x.metricId==='share'):undefined;
  if(!exact(checked,['key','fact'])||checked?.key!==recognitionPercentageShare||scalar?.quality!=='exact'||
   typeof scalar.value!=='string'||!/^(?:0|[1-9][0-9]{0,20})$/u.test(scalar.value)||!object(amount)||amount.unit!=='money'||
   scalar.value!==amount.value||!same(scalar,{quality:'exact',type:'money',role:'money',referenceEligible:true,value:scalar.value,
    producer:node!.id,output:recognitionPercentageShare,basisDigest,provenance:{...fact.provenance,locator:'metric:share',
    unit:'RUB',encoding:'minor_integer_string'}}))return null;
  share={value:scalar.value,factDigest:recognitionDigest(scalar)};
 }
 return {node:node!,parameters:p,planDigest:digest,share};
}

export function exactRecognitionPercentageReply(staged:NextRecognitionStaged,reply:NextRecognitionPublicationReply,basis:JsonObject,digest:string,budget:RecognitionWorkBudget){
 if(!exact(reply,['id','answer','quota','result'])||
  !exact(reply.answer,['registryVersion','generation','revision','computedAt','mode','text','calculation'])||
  reply.answer.generation!==basis.generation||reply.answer.revision!==basis.dataRevision||reply.answer.computedAt!==basis.asOf||
  !same(reply.result,{version:recognitionCheckpointVersion,status:'ok',planDigest:staged.planDigest,replayed:false,
   asOfRevision:basis.dataRevision,historical:false,understandingCalls:0}))return null;
 return exactRecognitionPercentage(staged,reply.answer,digest,budget);
}

export function percentageEditPin(basis:JsonObject){
 const pin={version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac};
 return basis.depositEdit===recognitionPercentageEditVersion&&basis.certificate===noModel&&isRecognitionCheckpoint(pin)?pin:null;
}

export function currentRecognitionPercentageEditParent(prior:Prior,pin:RecognitionCheckpoint,basis:JsonObject,budget:RecognitionWorkBudget){
 const {depositEdit,...plain}=basis;
 if(depositEdit!==recognitionPercentageEditVersion||!same(percentageEditPin(basis),pin)||
  !matchesCurrentRecognitionNativeParentBasis(prior,pin,plain)||prior.recordedBasis.checkpointHead!==null||
  prior.recordedBasis.checkpointMac!==null||!exact(prior.stored,['reply','staged'])||prior.stored.reply.id!==pin.head)return null;
 return exactRecognitionPercentageReply(prior.stored.staged,prior.stored.reply,prior.recordedBasis,prior.recordedBasisDigest,budget);
}

export function percentageEditDelta(before:VerifiedRecognitionNode,percent:unknown,issueTypedShare=false):VerifiedRecognitionNode|null{
 if(typeof percent!=='string'||percent===before.parameters?.[rate])return null;
 return {...before,parameters:{...before.parameters,[rate]:percent},...(issueTypedShare?{requestedOutputs:typedOutputs}:{})};
}
const issued=new WeakMap<object,RecognitionExtractionSource>();
export type RecognitionPercentageEdit=NonNullable<ReturnType<typeof prepareRecognitionPercentageEdit>>;
export function prepareRecognitionPercentageEdit(source:RecognitionExtractionSource,basis:JsonObject,pin:RecognitionCheckpoint,
 parent:NonNullable<ReturnType<typeof currentRecognitionPercentageEditParent>>,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
  !same(percentageEditPin(basis),pin)||source.frame.requestId===pin.head||source.evidence.syntax.length||
  source.evidence.incomplete.length||source.evidence.lexical.some(l=>l.kind==='entity'||l.quoted))return null;
 const m=decoded(source.evidence.text),position=m?.indices?.groups?.rate;
 if(!position)return null;
 budget.tick(source.evidence.lexical.length+source.evidence.text.length);
 const native=cap(),[start,end]=position, p=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:native.key,
  variant:native.variant,path:[rate],mode:'hypothesis'},budget,{start,end});
 if(p.status!=='scalar_proposal'||p.sourceUnit!=='percent'||p.slotUnit!=='percent')return null;
 const node=percentageEditDelta(parent.node,p.normalizedValue,true);
 if(!node?.parameters)return null;
 try{readRecognitionStandaloneCalculatorInput(native.key,native.variant,node.parameters,budget);}
 catch(e){if(e instanceof TypeError||e instanceof RecognitionWorkLimit)return null;throw e;}
 const {id,parameters}=node, semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{id,...native.surface,parameters}]}));
 const proof=freezeRecognitionValue({status:'proven' as const,mode:'percentage_base_edit' as const,frame:{...source.frame},node,
  semantic,expectedTask:semantic.tasks[0]!,obligations:[{id:'percentage-edit:rate',start,end,atom:{branch:id,owner:'percentage',
   kind:'parameter' as const,path:['parameters',rate],role:rate,unit:'percent',normalized:p.normalizedValue,
   polarity:'positive' as const,scope:'hypothetical' as const}}],
  parent:{pin:{...pin},planDigest:parent.planDigest}});
 issued.set(proof,source);return proof;
}
export const recognitionPercentageEditLive=(proof:RecognitionPercentageEdit,source:RecognitionExtractionSource)=>
 issued.get(proof)===source&&isIssuedRecognitionExtractionSource(source);
