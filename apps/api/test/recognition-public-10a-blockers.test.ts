import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {public10aCapturedBlocker,public10aHttpBlocker,public10aOfflineHold,validPublic10aBlocker} from './recognition-public-10a-blockers.ts';

type Evidence=Parameters<typeof public10aCapturedBlocker>[0];
const planless=(status:string,detail?:string)=>({stageJournal:{publication:{planDigest:null},outcomes:[{status,...(detail?{detail}:{})}]}}) as unknown as Evidence;
const executed=(reason:string,haveTrace:boolean)=>({stageJournal:{publication:{planDigest:'a'.repeat(64)},outcomes:[],localRouteTrace:haveTrace?{}:null},
 execution:{outputs:[{outputs:[{fact:{quality:'unavailable',reason}}]}]}}) as unknown as Evidence;
const signed=(...findings:string[])=>({findings,witness:'VERIFIED_COMMITTED_CAPTURE'});

test('absence of a verified bind or route witness cannot be renamed a missing source or unsupported role',()=>{
 assert.deepEqual(public10aCapturedBlocker(planless('unresolved')),signed('LOCAL_BINDING_UNPROVED'));
 assert.deepEqual(public10aCapturedBlocker(planless('unresolved','graph_blocked')),signed('SIGNED_GRAPH_COMPILATION_BLOCKED'));
 assert.deepEqual(public10aCapturedBlocker(planless('unsupported_structure')),signed('SIGNED_STRUCTURE_UNSUPPORTED'));
 assert.deepEqual(public10aCapturedBlocker(planless('reject_access')),signed('SIGNED_ACCESS_REJECTED'));
 assert.deepEqual(public10aCapturedBlocker(planless('clarify')),signed('SIGNED_CLARIFICATION_WITNESS_ABSENT'));
 assert.equal(public10aCapturedBlocker(planless('clarify'),true),undefined);
 assert.deepEqual(public10aCapturedBlocker(executed('private_user_input_ledger_window_unverified',false)),
  signed('COMPILED_ROUTE_WITNESS_ABSENT','SIGNED_OTHER_UNAVAILABILITY'));
});
test('specific signed refusal classes are independent of route proof and are never parsed out of answer text',()=>{
 assert.deepEqual(public10aCapturedBlocker(executed('ledger_quarter_window_unverified',true)),signed('SIGNED_WINDOW_NOT_CERTIFIED'));
 assert.deepEqual(public10aCapturedBlocker(executed('loan_mode_unverified_zero_payments',false)),
  signed('COMPILED_ROUTE_WITNESS_ABSENT','SIGNED_WINDOW_NOT_CERTIFIED'));
 assert.deepEqual(public10aCapturedBlocker(executed('ledger_matched_scope_unverified',true)),signed('SIGNED_SCOPE_SOURCE_UNPROVED'));
 assert.deepEqual(public10aCapturedBlocker(executed('ledger_scope_not_supported',true)),signed('SIGNED_SCOPE_UNSUPPORTED'));
 assert.deepEqual(public10aCapturedBlocker(executed('ledger_physical_flow_lineage_unverified',true)),signed('SIGNED_LINEAGE_UNPROVED'));
});
test('wire refusal requires exact status/code pair; held driver and predecessor never become captures',()=>{
 const err=public10aHttpBlocker(409,{code:'AI_STATE_CHANGED',message:'do not export this text'});
 assert.deepEqual(err,{witness:'AUTHENTIC_HTTP_REFUSAL',findings:['AUTHENTIC_C10_STATE_FENCE']});
 assert.deepEqual(public10aHttpBlocker(409,{code:'FORBIDDEN'}).findings,['HTTP_CAUSE_UNCLASSIFIED']);
 assert.deepEqual(public10aHttpBlocker(403,{code:'ASSISTANT_PILOT_ACCESS_DENIED'}).findings,['AUTHENTIC_ACCESS_DENIED']);
 assert.deepEqual(public10aHttpBlocker(401,{code:'AUTH_REQUIRED'}).findings,['AUTHENTIC_SESSION_REQUIRED']);
 assert.deepEqual(public10aOfflineHold('SPECIAL_EXECUTION_NOT_SUPPORTED')?.findings,['SPECIAL_DRIVER_NOT_AVAILABLE']);
 assert(validPublic10aBlocker(public10aOfflineHold('PRIOR_TURN_UNAVAILABLE'),'BLOCKED','PRIOR_TURN_UNAVAILABLE'));
 assert(!validPublic10aBlocker(public10aOfflineHold('PRIOR_TURN_UNAVAILABLE'),'BLOCKED','NO_VERIFIED_LOCAL_ROUTE'));
 assert(validPublic10aBlocker(err,'BLOCKED','HTTP_UNAVAILABLE',409));
 assert(!validPublic10aBlocker(err,'BLOCKED','HTTP_UNAVAILABLE',403));
 assert(!validPublic10aBlocker(err,'CAPTURED_NOT_GRADED',undefined));
 assert(!validPublic10aBlocker({witness:'VERIFIED_COMMITTED_CAPTURE',findings:['PASS']},'BLOCKED','NO_VERIFIED_LOCAL_ROUTE'));
 assert(!validPublic10aBlocker({...err,raw:'never accepted'},'BLOCKED','HTTP_UNAVAILABLE'));
 assert(!validPublic10aBlocker({witness:'VERIFIED_COMMITTED_CAPTURE',findings:['SIGNED_ACCESS_REJECTED','SIGNED_ACCESS_REJECTED']},'BLOCKED','NO_VERIFIED_LOCAL_ROUTE'));
});
