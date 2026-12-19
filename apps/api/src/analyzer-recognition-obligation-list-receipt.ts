import { uuid } from '../../../packages/finance-core/src/model.ts';
import type { RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { pgRevision } from './analyzer-recognition-read-contract.ts';

export const recognitionPlannedObligationIntent='planned_obligation_list';
export const recognitionPlannedObligationReady='planned_obligation_view_ready';
export const recognitionPlannedObligationPlaceholder='Просмотр сохранённых условий обязательств.';
const family='cashneuro-recognition-planned-obligation-view';
export const recognitionPlannedObligationReceiptVersion=`${family}/1` as const;
const edgesVersion='cashneuro-recognition-planned-obligation-edges/1';
const maxRevision=9_223_372_036_854_775_807n;

export const plannedObligationOnlyBasis=(basis:Readonly<Record<string,unknown>>)=>basis.plannedObligationView===recognitionPlannedObligationIntent&&
 basis.globalScope==='unfiltered'&&!Object.hasOwn(basis,'cashInspectionView')&&!Object.hasOwn(basis,'loanScheduleView')&&
 !Object.hasOwn(basis,'clarificationProtocol')&&!Object.hasOwn(basis,'clarificationTargetDigest');

/** Retained descriptor only, never a proof, callable read, signed result,
 * financial value or reference. `recipeDigest` records the verified closed
 * C04 recipe without retaining a Plan or its private inputs. C10 authenticates
 * the descriptor and exact owned dependency edge set separately. */
export type RecognitionPlannedObligationReceipt=Readonly<{
  version:typeof recognitionPlannedObligationReceiptVersion;frame:RecognitionSourceFrame;recipeDigest:string;
}>;
export type RecognitionPlannedObligationEdge=Readonly<{id:string;revision:string;role:'display'|'selector_witness'}>;
const isObject=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function dataField(value:object,key:string){
  const d=Object.getOwnPropertyDescriptor(value,key);return d!==undefined&&d.enumerable&&Object.hasOwn(d,'value');
}
function exact(value:unknown,keys:readonly string[]):value is Record<string,unknown>{
  return isObject(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null)&&
    Reflect.ownKeys(value).length===keys.length&&keys.every(k=>dataField(value,k));
}
const digest=(v:unknown):v is string=>typeof v==='string'&&v.length===64&&/^[a-f0-9]+$/u.test(v);
function exactId(value:unknown):value is string{
  if(typeof value!=='string'||value.length!==36)return false;
  try{return uuid(value)===value;}catch{return false;}
}
function isFrame(value:unknown):value is RecognitionSourceFrame{
  return exact(value,['requestId','sourceDigest','basisDigest'])&&exactId(value.requestId)&&digest(value.sourceDigest)&&digest(value.basisDigest);
}
export function decodeRecognitionPlannedObligationReceipt(value:unknown,frame:RecognitionSourceFrame):RecognitionPlannedObligationReceipt|null{
  if(!exact(value,['version','frame','recipeDigest'])||value.version!==recognitionPlannedObligationReceiptVersion||
    !isFrame(value.frame)||!digest(value.recipeDigest)||value.frame.requestId!==frame.requestId||
    value.frame.sourceDigest!==frame.sourceDigest||value.frame.basisDigest!==frame.basisDigest)return null;
  return Object.freeze({version:recognitionPlannedObligationReceiptVersion,frame:Object.freeze({...value.frame}),recipeDigest:value.recipeDigest});
}
function ownValue(v:unknown,key:string):unknown{
  if(v===null||typeof v!=='object')return undefined;
  const d=Object.getOwnPropertyDescriptor(v,key);return d&&d.enumerable&&Object.hasOwn(d,'value')?d.value:undefined;
}
const outputMarked=(v:unknown)=>{const version=ownValue(v,'version');return typeof version==='string'&&(version===family||version.startsWith(family+'/'));};
const branchMarked=(v:unknown)=>ownValue(v,'status')===recognitionPlannedObligationReady||outputMarked(ownValue(v,'output'));
const invalid={status:'invalid' as const};

/** An expected marker, placeholder, status or descriptor-family marker closes
 * fallbacks even if the remaining object is malformed/newer. The exact
 * successful namespace intentionally differs from saved hypothetical views:
 * this is a fresh planned registry read and has no historical parent. */
export function inspectRecognitionPlannedObligationStaging(value:unknown,frame:RecognitionSourceFrame,expectedMode:unknown,answerText:unknown){
  const outcomes=ownValue(value,'outcomes');
  if(expectedMode===undefined&&answerText!==recognitionPlannedObligationPlaceholder&&
    !(Array.isArray(outcomes)?Object.keys(outcomes).some(key=>branchMarked(ownValue(outcomes,key))):branchMarked(outcomes)))return {status:'not_planned_obligation' as const};
  if(expectedMode!==recognitionPlannedObligationIntent||answerText!==recognitionPlannedObligationPlaceholder||
    !exact(value,['outcomes','execution','planDigest'])||!Array.isArray(outcomes)||outcomes.length!==1||
    Object.getPrototypeOf(outcomes)!==Array.prototype||Reflect.ownKeys(outcomes).length!==2||!dataField(outcomes,'0')||
    value.execution!==null||value.planDigest!==null)return invalid;
  const branch:unknown=outcomes[0];
  if(!exact(branch,['id','status','output'])||branch.id!=='request'||branch.status!==recognitionPlannedObligationReady)return invalid;
  const receipt=decodeRecognitionPlannedObligationReceipt(branch.output,frame);
  return receipt?{status:'marked_planned_obligation' as const,receipt}:invalid;
}

/** Validate the actual independently re-read private DB edges, not copies
 * from a ticket/descriptor. The caller still checks current source revisions,
 * ownership, coverage and exact selector witnesses. A signed empty dependency
 * set is distinct from an old result without the planned-obligation namespace.
 * Do not change the legacy dependency encoding for other result kinds. */
export function plannedRecognitionObligationDependencyEvidence(value:unknown){
  if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||value.length>120||Reflect.ownKeys(value).length!==value.length+1)return null;
  const edges:RecognitionPlannedObligationEdge[]=[];
  let after='';
  for(let i=0;i<value.length;i++){
    if(!dataField(value,String(i)))return null;
    const e:unknown=value[i];
    if(!exact(e,['id','revision','role'])||!exactId(e.id)||e.id<=after||!pgRevision(e.revision)||BigInt(e.revision)>maxRevision||
      (e.role!=='display'&&e.role!=='selector_witness'))return null;
    edges.push(Object.freeze({id:e.id,revision:e.revision,role:e.role}));after=e.id;
  }
  return Object.freeze({transactions:Object.freeze([]),statementFiles:Object.freeze([]),
    plannedObligations:Object.freeze({version:edgesVersion,edges:Object.freeze(edges)})});
}
