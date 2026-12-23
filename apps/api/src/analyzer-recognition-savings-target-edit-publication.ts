import {isDeepStrictEqual as same} from 'node:util';
import type {Answer,Quota} from '../../../packages/analyzer/src/types.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {invokeRecognitionCalculator} from './analyzer-recognition-calculators.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator,recognitionSavingsScheduleFixtureCapability} from './analyzer-recognition-native-calculators.ts';
import {isRecognitionCheckpoint,isRecognitionSavingsEditVersion,recognitionCheckpointVersion,recognitionSavingsTargetEditVersion,recognitionContributionHorizonEditVersion,isRecognitionGoalToolSwitchVersion}
 from './analyzer-recognition-read-contract.ts';
import type {RecognitionSavingsEditVersion} from './analyzer-recognition-read-contract.ts';
import type {PreparedRecognitionSavingsTargetEdit} from './analyzer-recognition-savings-target-edit.ts';
import type {RecognitionSavingsTargetEditAdmission} from './analyzer-recognition-savings-target-edit-admission.ts';
import type {NextRecognitionStaged,NextRecognitionPublicationReply} from './analyzer-next-store.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

import {goalSwitchTarget} from './analyzer-recognition-goal-tool-switch.ts';

export const savingsTargetEditPlaceholder='Сохранённое изменение цели накопления.';

const variant='registered',output=recognitionResultKey;
const digest=(v:unknown):v is string=>typeof v==='string'&&v.length===64&&/^[a-f0-9]+$/u.test(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const exact=(v:unknown,names:readonly string[]):v is Record<string,unknown>=>object(v)&&Reflect.ownKeys(v).length===names.length&&
 names.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
export type SavedSavingsTargetEdit=Readonly<{
 descriptor:PreparedRecognitionSavingsTargetEdit['descriptor'];
 nativePlanDigest:string;
 answerDigest:string;
}>;
type Descriptor=PreparedRecognitionSavingsTargetEdit['descriptor'];
const family=(d:Descriptor)=>{
 if(isRecognitionGoalToolSwitchVersion(d.version)){
  if(!goalSwitchTarget(d.tool,d.version))throw new TypeError('ANALYZER_UNSUPPORTED_TARGET');
  return recognitionNativeCalculator(d.tool)!;
 }
 return d.version===recognitionContributionHorizonEditVersion?recognitionNativeCalculator('savings_goal')!:recognitionSavingsScheduleFixtureCapability();
};
const planDigest=(id:string,parameters:JsonObject,d:Descriptor)=>recognitionDigest({
 steps:[{id,action:'compute',operation:family(d).key,inputs:parameters}],outputs:[{ref:id,output}],
});

function display(calculation:NonNullable<Answer['calculation']>,d:Descriptor):Answer{
 return {registryVersion,mode:'deterministic',calculation,text:family(d).render(calculation)};
}
export const savingsTargetEditStoredAnswer=(version:RecognitionSavingsEditVersion=recognitionSavingsTargetEditVersion):Answer=>
 ({registryVersion,mode:'deterministic',text:version===recognitionSavingsTargetEditVersion?
  savingsTargetEditPlaceholder:isRecognitionGoalToolSwitchVersion(version)?'Сохранённый переход к другому расчёту.':version===recognitionContributionHorizonEditVersion?'Сохранённое изменение срока накопления.':'Сохранённое изменение списка пополнений.'});
const answerWithBasis=(answer:Answer,basis:JsonObject):Answer=>({...answer,generation:String(basis.generation),
 revision:String(basis.dataRevision),computedAt:String(basis.asOf)});

/** After the ordinary coordinator verifies the actual native C09 receipt,
 * detach the prospective answer from the *durable* result of this synthetic
 * lane. The original source amounts and the reconstructed display stay in memory. */
export function stageSavingsTargetEditStorage(admitted:RecognitionSavingsTargetEditAdmission,staged:NextRecognitionStaged,answer:Answer){
 const {node,descriptor}=admitted,p=node.parameters,exec=staged.execution,root=exec?.outputs[0],item=root?.outputs[0],fact=item?.fact;
 const calculation=answer.calculation,cap=family(descriptor);
 if(!p||staged.planDigest!==planDigest(node.id,p,descriptor)||
  !same(staged.outcomes,[{id:'request',status:'semantic_ready',nodes:[node]}])||
  exec?.status!=='ok'||!same(exec.metrics,{invocations:1,materializations:0})||!same(exec.nodeStates,[[node.id,'ok']])||
  exec.outputs.length!==1||root?.status!=='ok'||root.id!==node.id||root.outputs.length!==1||item?.key!==output||
  !calculation||calculation.kind!==cap.owner||calculation.input.kind!==cap.owner||
  !same(fact,{quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:calculation,producer:node.id,
   output,basisDigest:descriptor.frame.basisDigest,provenance:{basisDigest:descriptor.frame.basisDigest,planDigest:staged.planDigest,
    registryHash:recognitionWire.registryHash,stepId:node.id,owner:cap.owner,variant,
    inputDigest:recognitionDigest({id:node.id,action:'compute',operation:cap.key,inputs:p}),
    calculatorVersion:calculation.version,sourceReceipts:[],locator:'native_result'}})||
  !same(answer,display(calculation,descriptor)))return null;
 return freezeRecognitionValue({receipt:{descriptor,nativePlanDigest:staged.planDigest,answerDigest:recognitionDigest(answer)},
  stage:{planDigest:null,execution:null,outcomes:[]},
  answer:savingsTargetEditStoredAnswer(descriptor.version)} satisfies {receipt:SavedSavingsTargetEdit;stage:NextRecognitionStaged;answer:Answer});
}

/** Match a known authenticated child record only; this does not authenticate
 * anything. No fallback for wrong version, placeholder or partial kind. */
export function decodeSavedSavingsTargetEdit(value:unknown,staged:NextRecognitionStaged,reply:NextRecognitionPublicationReply,
 basis:JsonObject,frame:RecognitionSourceFrame,quota:Quota):SavedSavingsTargetEdit|null{
 if(!exact(value,['descriptor','answerDigest','nativePlanDigest'])||!digest(value.answerDigest)||!digest(value.nativePlanDigest)||
  !object(value.descriptor)||!exact(value.descriptor,['version','frame','parent','parentPlanDigest',...(isRecognitionGoalToolSwitchVersion(value.descriptor.version)?['tool']:[])])||
  isRecognitionGoalToolSwitchVersion(value.descriptor.version)&&!goalSwitchTarget(value.descriptor.tool,value.descriptor.version)||
  !isRecognitionSavingsEditVersion(value.descriptor.version)||value.descriptor.version!==basis.savingsTargetEdit||!same(value.descriptor.frame,frame)||
  !isRecognitionCheckpoint(value.descriptor.parent)||value.descriptor.parent.head===frame.requestId||
  value.descriptor.parent.head!==basis.checkpointHead||value.descriptor.parent.mac!==basis.checkpointMac||
  !digest(value.descriptor.parentPlanDigest)||
  !same(staged,{planDigest:null,outcomes:[],execution:null})||
  !same(reply,{id:frame.requestId,answer:answerWithBasis(savingsTargetEditStoredAnswer(value.descriptor.version),basis),quota,
   result:{version:recognitionCheckpointVersion,status:'planless',planDigest:null,replayed:false,
    asOfRevision:basis.dataRevision,historical:false,understandingCalls:0}}))return null;
 return freezeRecognitionValue(value as SavedSavingsTargetEdit);
}

export function projectSavedSavingsTargetEdit(saved:SavedSavingsTargetEdit,prepared:PreparedRecognitionSavingsTargetEdit,
 basis:JsonObject,budget:RecognitionWorkBudget):Answer|null{
 if(!same(prepared.descriptor,saved.descriptor)||saved.nativePlanDigest!==planDigest('calculator',prepared.parameters,saved.descriptor))return null;
 const calculation=invokeRecognitionCalculator(family(saved.descriptor).key,variant,prepared.parameters,budget),answer=display(calculation,saved.descriptor);
 return recognitionDigest(answer)===saved.answerDigest?answerWithBasis(answer,basis):null;
}
