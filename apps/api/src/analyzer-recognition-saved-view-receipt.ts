import {uuid} from '../../../packages/finance-core/src/model.ts';
import type {RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {isRecognitionCheckpoint,isRecognitionDepositExplanationView,isRecognitionLoanExplanationView,recognitionLoanPairComparisonView} from './analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';

export const recognitionSavedViewVersion='cashneuro-recognition-saved-view/1';
export const recognitionSavedCashViewPlaceholder='Просмотр сохранённого кассового сценария.';
export const recognitionSavedLoanViewPlaceholder='Просмотр сохранённого графика кредита.';
export const recognitionSavedDepositExplanationPlaceholder='Просмотр объяснения сохранённого вклада.';
export const recognitionSavedLoanExplanationPlaceholder='Просмотр объяснения сохранённого кредита.';
export const recognitionSavedLoanPairPlaceholder='Сравнение сохранённых графиков кредита.';
export const isRecognitionSavedViewPlaceholder=(text:unknown)=>text===recognitionSavedCashViewPlaceholder||text===recognitionSavedLoanViewPlaceholder||
 text===recognitionSavedLoanPairPlaceholder||text===recognitionSavedDepositExplanationPlaceholder||text===recognitionSavedLoanExplanationPlaceholder;
export const recognitionSavedViewPlaceholder=(view:RecognitionSavedView)=>view==='loan_payment_interest_chart'?
 recognitionSavedLoanViewPlaceholder:view===recognitionLoanPairComparisonView?recognitionSavedLoanPairPlaceholder:isRecognitionDepositExplanationView(view)?recognitionSavedDepositExplanationPlaceholder:
 isRecognitionLoanExplanationView(view)?recognitionSavedLoanExplanationPlaceholder:recognitionSavedCashViewPlaceholder;
const views={
 deposit_result_plain:{owner:'deposit',format:'text'},
 deposit_result_formula:{owner:'deposit',format:'text'},
 loan_result_plain:{owner:'loan',format:'text'},
 loan_result_formula:{owner:'loan',format:'text'},
 [recognitionLoanPairComparisonView]:{owner:'loan',format:'text'},
 loan_payment_interest_chart:{owner:'loan',format:'chart'},
 cash_shortage_days:{owner:'cash_schedule',format:'table'},
 cash_minimum_opening:{owner:'cash_schedule',format:'number'},
} as const;
export type RecognitionSavedView=keyof typeof views;
/** A descriptor, never a capability. The surrounding signed publication and a fresh,
 * authorized read of the native parent at its exact plan digest are separately required.
 * No computed value, rendered text, calculation, source excerpt, or new plan here. */
export type RecognitionSavedViewReceipt=Readonly<{
 version:typeof recognitionSavedViewVersion;view:RecognitionSavedView;frame:RecognitionSourceFrame;
 parent:RecognitionCheckpoint;parentPlanDigest:string;
}>;
const object=(v:unknown):v is Record<PropertyKey,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>object(v)&&
 (Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)&&Reflect.ownKeys(v).length===keys.length&&
 keys.every(key=>{const d=Object.getOwnPropertyDescriptor(v,key);return d!==undefined&&d.enumerable&&Object.hasOwn(d,'value');});
const digest=(v:unknown):v is string=>typeof v==='string'&&v.length===64&&/^[a-f0-9]+$/u.test(v);
const isView=(v:unknown):v is RecognitionSavedView=>typeof v==='string'&&Object.hasOwn(views,v);
function isSourceFrame(v:unknown):v is RecognitionSourceFrame {
 if(!exact(v,['requestId','sourceDigest','basisDigest'])||!digest(v.sourceDigest)||!digest(v.basisDigest))return false;
 try{return typeof v.requestId==='string'&&v.requestId.length===36&&uuid(v.requestId)===v.requestId;}catch{return false;}
}
export function decodeRecognitionSavedViewReceipt(value:unknown,expectedFrame:RecognitionSourceFrame):RecognitionSavedViewReceipt|null {
 if(!exact(value,['version','view','frame','parent','parentPlanDigest'])||value.version!==recognitionSavedViewVersion||
  !isView(value.view)||!isSourceFrame(value.frame)||!exact(value.parent,['version','head','mac'])||!isRecognitionCheckpoint(value.parent)||
  value.parent.head.length!==36||!digest(value.parentPlanDigest)||value.parent.head===value.frame.requestId||
  value.frame.requestId!==expectedFrame.requestId||
  value.frame.sourceDigest!==expectedFrame.sourceDigest||value.frame.basisDigest!==expectedFrame.basisDigest)return null;
 return Object.freeze({version:recognitionSavedViewVersion,view:value.view,frame:Object.freeze({...value.frame}),
  parent:Object.freeze({...value.parent}),parentPlanDigest:value.parentPlanDigest});
}
export function recognitionSavedViewShape(view:RecognitionSavedView){
 const shape=views[view];
 return Object.freeze({owner:shape.owner,presentation:Object.freeze({format:shape.format,detail:'normal' as const})});
}
const family='cashneuro-recognition-saved-view';
const outputMarker=(o:unknown)=>object(o)&&typeof o.version==='string'&&(o.version===family||o.version.startsWith(family+'/'));
const markedBranch=(b:unknown)=>object(b)&&(b.status==='view_ready'||outputMarker(b.output));

/** Keep invalid and unrelated distinct: a newer version or a status-mismatched
 * marker must never fall back to ordinary text, a command, or generic replay. */
export function inspectRecognitionSavedViewStaging(value:unknown,expectedFrame:RecognitionSourceFrame){
 const outcomes=object(value)?value.outcomes:null;
 if(!(Array.isArray(outcomes)?outcomes.some(markedBranch):markedBranch(outcomes)))return {status:'not_view' as const};
 const invalid={status:'invalid' as const};
 if(!exact(value,['outcomes','execution','planDigest'])||!Array.isArray(outcomes)||outcomes.length!==1||
  value.execution!==null||value.planDigest!==null)return invalid;
 const item:unknown=outcomes[0];
 if(!exact(item,['id','status','output'])||item.id!=='request'||item.status!=='view_ready')return invalid;
 const receipt=decodeRecognitionSavedViewReceipt(item.output,expectedFrame);
 return receipt?{status:'marked_view' as const,receipt}:invalid;
}
/** Temporary read fence until the parent is reopened under the current authorization
 * and the answer can be reconstructed. In particular, never serve the placeholder. */
export function recognitionSavedViewReadBlocked(staged:unknown,answerText:unknown,frame:RecognitionSourceFrame):boolean {
 return isRecognitionSavedViewPlaceholder(answerText)||inspectRecognitionSavedViewStaging(staged,frame).status!=='not_view';
}
