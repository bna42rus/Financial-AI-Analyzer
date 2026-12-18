/** Test-only judgement of frozen historical outcome and explicit visible
 * presentation assertions. It consumes protected observations, not a model's
 * claims, and deliberately does not approve any broad status translation. */
import { recognitionPublicationVersion } from '../src/analyzer-recognition-publication.ts';
import { recognitionCheckpointVersion } from '../src/analyzer-recognition-read-contract.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import type { JsonValue } from '../src/analyzer-recognition-wire.ts';

type Obj=Record<string,unknown>;
type Observed=Readonly<{visibleResponse?:unknown;stageJournal?:unknown;execution?:unknown}>;
type Expected=Readonly<{status:string;checks:readonly Readonly<{path:string;op:string;value?:unknown}>[]}>;
type Grade='PASS'|'FAIL'|'NOT_RUN'|'NEEDS_REVIEW';
type Reason='NO_PERSISTED_OUTCOME'|'UNPROVED_OUTCOME'|'SAME_COMPLETE_RESULT'|'PARTIAL_DIFFERS_FROM_COMPLETED'|
  'NO_EXECUTED_RESULT_FOR_COMPLETED'|'COMPUTE_DIFFERS_FROM_NON_COMPUTE'|'NO_APPROVED_EQUIVALENCE';
type Outcome=Readonly<{status:Grade;reason:Reason}>;
const obj=(o:unknown):o is Obj=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype;
const objects=(a:unknown):a is Obj[]=>Array.isArray(a)&&a.every(obj);
const sha=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x);
const noResult=['unsupported','unrelated','waiting','ambiguous','explanation','discarded','failed'];
const grade=(status:Grade,reason:Reason):Outcome=>({status,reason});
const unavailableModes=new Set(['unavailable','clarification']);

/** Reconcile the exact reply plus execution to the authenticated capture.
 * Planless may be proved only from a real null Plan/checkpoint, not by
 * treating a missing plan observation as a negative evaluation. */
function observedOutcome(a:Observed){
 const {visibleResponse:v,stageJournal:j,execution:e}=a;
 if(!obj(v)||v.httpStatus!==200||!obj(v.body)||!obj(v.body.result)||!obj(v.body.answer)||!obj(j)||
    j.requestState!=='completed'||j.observedLane!=='local'||j.observedCallReceipts!==0||j.observedReservations!==0||
    !objects(j.outcomes)||!j.outcomes.length||!obj(j.publication))return null;
 const {body}=v,{result,answer}=body as {result:Obj;answer:Obj};
 const p=j.publication,status=result.status,plan=result.planDigest;
 if(result.version!==recognitionCheckpointVersion||p.version!==recognitionPublicationVersion||!body.id||body.id!==p.requestId||
    result.historical!==false||result.replayed!==false||result.understandingCalls!==0||
    typeof answer.text!=='string'||!answer.text.trim()||!['ok','partial','unavailable','planless'].includes(String(status))||
    !sha(p.resultDigest)||!sha(p.basisDigest)||!sha(p.sourceDigest)||p.planDigest!==plan)return null;
 try{
  const execution=e??null;
  if(recognitionDigest({reply:body,staged:{outcomes:j.outcomes,execution,planDigest:plan}} as JsonValue)!==p.resultDigest)return null;
  if(status==='planless'){
   if(plan!==null||execution!==null||j.outcomes.some(o=>o.status==='semantic_ready'||o.status==='interpreted_needs_compilation'||
       Array.isArray(o.nodes)&&o.nodes.length)||!unavailableModes.has(String(answer.mode)))return null;
  }else if(!sha(plan)||!obj(execution)||!objects(execution.outputs)||!execution.outputs.length||
     (status==='partial'?!['partial','ok'].includes(String(execution.status)):execution.status!==status)){
   return null;
  }
  if(status==='unavailable'&&(!obj(execution)||!objects(execution.outputs)||!unavailableModes.has(String(answer.mode))||
     !execution.outputs.every(r=>r.status==='unavailable'&&objects(r.outputs)&&r.outputs.length&&
       r.outputs.every(o=>obj(o.fact)&&o.fact.quality==='unavailable'))))return null;
  return {status,answer,execution,outcomes:j.outcomes};
 }catch{return null;}
}

/** Only a wholly exact, independently checked direct graph is observationally
 * equivalent to the old completed case. Partial values remain distinct. */
export function grade10ATerminal(expected:Expected,a:Observed,provedGraph:boolean):Outcome {
 const observed=observedOutcome(a);
 if(!observed)return grade('NOT_RUN','NO_PERSISTED_OUTCOME');
 const {status,answer,execution,outcomes}=observed,wantsCompleted=expected.status==='completed';
 if(!(wantsCompleted||noResult.includes(expected.status)))return grade('NOT_RUN','UNPROVED_OUTCOME');
 if(wantsCompleted&&status==='partial')return grade('NEEDS_REVIEW','PARTIAL_DIFFERS_FROM_COMPLETED');
 if(wantsCompleted&&(status==='planless'||status==='unavailable'))return grade('FAIL','NO_EXECUTED_RESULT_FOR_COMPLETED');
 // An old non-compute outcome cannot be distinguished from an undifferentiated
 // planless answer. Without an approved status vocabulary crosswalk, hold it.
 const exact=status==='ok'&&answer.mode==='deterministic'&&provedGraph&&obj(execution)&&
   objects(execution.outputs)&&execution.outputs.every(r=>r.status==='ok'&&objects(r.outputs)&&r.outputs.length&&
      r.outputs.every(o=>obj(o.fact)&&o.fact.quality==='exact'))&&
   outcomes.every(o=>o.status==='semantic_ready'||o.status==='interpreted_needs_compilation');
 if(exact&&!wantsCompleted)return grade('FAIL','COMPUTE_DIFFERS_FROM_NON_COMPUTE');
 if(exact&&wantsCompleted)return grade('PASS','SAME_COMPLETE_RESULT');
 return grade('NEEDS_REVIEW','NO_APPROVED_EQUIVALENCE');
}

/** A precise frozen format/explicit chart mismatch is a defensible negative.
 * A matching field alone cannot show T8 browser/admin display completeness. */
export function grade10AExplicitPresentation(expected:Expected,a:Observed):'FAIL'|'NOT_RUN'{
 const observed=observedOutcome(a);
 if(!observed)return 'NOT_RUN';
 const {answer}=observed;
 for(const check of expected.checks){
  if(check.op!=='eq'||typeof check.value!=='string')continue;
  if(check.path==='answer.presentation.format'&&(!obj(answer.presentation)||answer.presentation.format!==check.value))return 'FAIL';
  if(check.path==='answer.result.chart'&&(!obj(answer.result)||answer.result.chart!==check.value))return 'FAIL';
 }
 return 'NOT_RUN';
}
