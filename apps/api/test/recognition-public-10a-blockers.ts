/** Test-only coarse observations. No request text, IDs, financial facts, model
 * output, or user-facing reason strings are returned by this extractor. */
import type {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
type Evidence=Awaited<ReturnType<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>>['evidence'];
type Witness='VERIFIED_COMMITTED_CAPTURE'|'AUTHENTIC_HTTP_REFUSAL'|'OFFLINE_LANE_NOT_RUN'|'PREDECESSOR_NOT_RUN';
const findings={
 VERIFIED_COMMITTED_CAPTURE:['LOCAL_BINDING_UNPROVED','COMPILED_ROUTE_WITNESS_ABSENT','SIGNED_WINDOW_NOT_CERTIFIED','SIGNED_SCOPE_SOURCE_UNPROVED',
  'SIGNED_LINEAGE_UNPROVED','SIGNED_SCOPE_UNSUPPORTED','SIGNED_DEPENDENCY_UNAVAILABLE','SIGNED_OTHER_UNAVAILABILITY','SIGNED_ACCESS_REJECTED',
  'SIGNED_STRUCTURE_UNSUPPORTED','SIGNED_GRAPH_COMPILATION_BLOCKED','SIGNED_CLARIFICATION_WITNESS_ABSENT','SIGNED_MODEL_RESULT_UNAVAILABLE',
  'SIGNED_VIEW_OR_COMMAND_UNPROVED','SIGNED_TECHNICAL_BLOCK','SIGNED_OTHER_PLANLESS'],
 AUTHENTIC_HTTP_REFUSAL:['AUTHENTIC_SESSION_REQUIRED','AUTHENTIC_ACCESS_DENIED','AUTHENTIC_C10_STATE_FENCE','AUTHENTIC_CHAT_PROTOCOL_FENCE','HTTP_CAUSE_UNCLASSIFIED'],
 OFFLINE_LANE_NOT_RUN:['LOCAL_ROUTE_NOT_DECLARED','SPECIAL_DRIVER_NOT_AVAILABLE','DATASET_NOT_SUPPORTED','OTHER_DATASET_NOT_SELECTED'],
 PREDECESSOR_NOT_RUN:['EARLIER_TURN_NOT_VERIFIED'],
} as const satisfies Record<Witness,readonly string[]>;
const vocab:Readonly<Record<Witness,readonly string[]>>=findings;
type Finding=(typeof findings)[Witness][number];
export type Public10aBlocker=Readonly<{witness:Witness;findings:readonly Finding[]}>;
const emit=(witness:Witness,...items:Finding[]):Public10aBlocker=>({witness,findings:[...new Set(items)].sort()});
const unavailable=new Map<string,Finding>([
 ...['ledger_unverified_zero','loan_mode_unverified_zero_payments','ledger_daily_calendar_day_unverified','ledger_quarter_calendar_unverified',
  'ledger_quarter_window_unverified','ledger_weekpart_window_unverified','ledger_physical_window_unverified','ledger_purchase_window_unverified',
  'ledger_extreme_rows_require_complete_reconciled_window'].map(reason=>[reason,'SIGNED_WINDOW_NOT_CERTIFIED'] as const),
 ...['ledger_matched_scope_unverified','ledger_quarter_scope_unavailable','ledger_weekpart_source_unproved','ledger_weekpart_source_changed',
  'ledger_bank_not_in_workspace'].map(reason=>[reason,'SIGNED_SCOPE_SOURCE_UNPROVED'] as const),
 ...['ledger_quarter_lineage_unverified','ledger_physical_flow_lineage_unverified','ledger_purchase_statistic_lineage_unverified'].map(reason=>
  [reason,'SIGNED_LINEAGE_UNPROVED'] as const),
 ...['ledger_scope_not_supported','ledger_calendar_basis_not_supported','ledger_bank_scope_not_supported'].map(reason=>
  [reason,'SIGNED_SCOPE_UNSUPPORTED'] as const),
 ['dependency_unavailable','SIGNED_DEPENDENCY_UNAVAILABLE'],
]);

// Only call on the authentic response passed back from the in-process HTTP
// route. A free-text message or a status number alone is not a proven cause.
export function public10aHttpBlocker(status:number,payload:unknown):Public10aBlocker{
 const desc=typeof payload==='object'&&payload!==null?Object.getOwnPropertyDescriptor(payload,'code'):undefined;
 const code=desc&&'value'in desc?desc.value:undefined;
 return emit('AUTHENTIC_HTTP_REFUSAL',status===401&&code==='AUTH_REQUIRED'?'AUTHENTIC_SESSION_REQUIRED':
  status===403&&['FORBIDDEN','ASSISTANT_PILOT_ACCESS_DENIED','STAGING_ACCEPTANCE_AUTHORIZATION_DENIED'].includes(code)?'AUTHENTIC_ACCESS_DENIED':
  status===409&&code==='AI_STATE_CHANGED'?'AUTHENTIC_C10_STATE_FENCE':
  status===409&&code==='AI_CHAT_PROTOCOL_CHANGED'?'AUTHENTIC_CHAT_PROTOCOL_FENCE':'HTTP_CAUSE_UNCLASSIFIED');
}
export function public10aOfflineHold(reason:string):Public10aBlocker|undefined{
 switch(reason){
  case 'LOCAL_ROUTE_NOT_DECLARED':return emit('OFFLINE_LANE_NOT_RUN','LOCAL_ROUTE_NOT_DECLARED');
  case 'SPECIAL_EXECUTION_NOT_SUPPORTED':return emit('OFFLINE_LANE_NOT_RUN','SPECIAL_DRIVER_NOT_AVAILABLE');
  case 'DATASET_NOT_SUPPORTED':return emit('OFFLINE_LANE_NOT_RUN','DATASET_NOT_SUPPORTED');
  case 'DATASET_NOT_SELECTED':return emit('OFFLINE_LANE_NOT_RUN','OTHER_DATASET_NOT_SELECTED');
  case 'PRIOR_TURN_UNAVAILABLE':return emit('PREDECESSOR_NOT_RUN','EARLIER_TURN_NOT_VERIFIED');
  default:return undefined;
 }
}

/** Only consume the already-verified HTTP↔committed PG digest capture from
 * beginLocalRecognitionHttpObservation. A signed reason applies to that
 * exact execution/branch only; a missing observer cannot infer that reason. */
export function public10aCapturedBlocker(evidence:Evidence,clarificationVerified=false):Public10aBlocker|undefined{
 const {stageJournal:j,execution}=evidence;
 if(j.verifiedSavedView||clarificationVerified)return undefined;
 const f:Finding[]=[];
 for(const row of execution?.outputs??[])for(const {fact} of row.outputs){
  if(fact.quality==='unavailable')f.push(unavailable.get(fact.reason)??'SIGNED_OTHER_UNAVAILABILITY');
 }
 if(j.publication.planDigest!==null&&!j.localRouteTrace)f.push('COMPILED_ROUTE_WITNESS_ABSENT');
 if(j.publication.planDigest===null)for(const o of j.outcomes){
  switch(o.status){
   case 'reject_access':f.push('SIGNED_ACCESS_REJECTED');break;
   case 'unsupported_structure':f.push('SIGNED_STRUCTURE_UNSUPPORTED');break;
   case 'technical_block':f.push('SIGNED_TECHNICAL_BLOCK');break;
   case 'clarify':f.push('SIGNED_CLARIFICATION_WITNESS_ABSENT');break;
   case 'unresolved':f.push(o.detail==='graph_blocked'?'SIGNED_GRAPH_COMPILATION_BLOCKED':
    o.detail==='model_result_unavailable'?'SIGNED_MODEL_RESULT_UNAVAILABLE':o.detail==='command_or_view_unproved'?'SIGNED_VIEW_OR_COMMAND_UNPROVED':
    'LOCAL_BINDING_UNPROVED');break;
   default:f.push('SIGNED_OTHER_PLANLESS');
  }
 }
 return f.length?emit('VERIFIED_COMMITTED_CAPTURE',...f):undefined;
}

/** A local diagnostic export is not a signed receipt. Scope the permitted
 * enum to its observed boundary; arbitrary evidence fields never score. */
export function validPublic10aBlocker(value:unknown,outcome:unknown,reason:unknown,httpStatus?:unknown):boolean{
 if(typeof value!=='object'||value===null||Object.getPrototypeOf(value)!==Object.prototype||!('witness'in value)||!('findings'in value)||
  Object.keys(value).length!==2||typeof value.witness!=='string'||!Object.hasOwn(vocab,value.witness)||!Array.isArray(value.findings)||
  !value.findings.length)return false;
 const v=value as Public10aBlocker;
 if(v.findings.some((f,i)=>typeof f!=='string'||!vocab[v.witness].includes(f)||(i>0&&v.findings[i-1]!>=f)))return false;
 if(v.witness==='PREDECESSOR_NOT_RUN')return outcome==='BLOCKED'&&reason==='PRIOR_TURN_UNAVAILABLE';
 if(v.witness==='OFFLINE_LANE_NOT_RUN')return outcome==='BLOCKED'&&v.findings.length===1&&public10aOfflineHold(String(reason))?.findings[0]===v.findings[0];
 if(v.witness==='AUTHENTIC_HTTP_REFUSAL'){
  const [f]=v.findings;
  return outcome==='BLOCKED'&&reason==='HTTP_UNAVAILABLE'&&v.findings.length===1&&typeof httpStatus==='number'&&Number.isSafeInteger(httpStatus)&&
   httpStatus>=300&&httpStatus<=599&&(f==='HTTP_CAUSE_UNCLASSIFIED'||(f==='AUTHENTIC_SESSION_REQUIRED'?httpStatus===401:
    f==='AUTHENTIC_ACCESS_DENIED'?httpStatus===403:httpStatus===409));
 }
 return outcome==='BLOCKED'?reason==='NO_VERIFIED_LOCAL_ROUTE':outcome==='CAPTURED_NOT_GRADED'||outcome==='LEGACY_ASSERTIONS_FAIL';
}
