import {isDeepStrictEqual} from 'node:util';
import type {PoolClient} from 'pg';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionHasNoCommercialRows} from '../src/analyzer-recognition-commercial-guard.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {readRecognitionScopedCompoundResult,recheckRecognitionScopedCompoundResult} from '../src/analyzer-recognition-scoped-compound-plan.ts';
import type {ScopedCompoundPlanProof,ScopedCompoundResultProof} from '../src/analyzer-recognition-scoped-compound-plan.ts';
import {freezeRecognitionValue,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

export const scopedCompoundLocalPreflightVersion='cashneuro-recognition-scoped-compound-local-preflight/1';
type Scope=Readonly<{ownerId:string;chatId:string;chatEpoch:string;generation:string}>;
type Grant=Readonly<{profile:'disposable_local_preflight'}>;
const grants=new WeakMap<Grant,{db:PoolClient;scope:Scope}>();
const uuid=(x:string)=>x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(x);

/** For the existing disposable test fixture only, inside its live FINANCE
 * actor transaction. Not an HTTP or operator capability. Even this object
 * expires when its test transaction callback returns; copies are inert. */
export async function withScopedCompoundPublicationPreflightGrant<T>(db:PoolClient,scope:Scope,
 use:(grant:Grant)=>Promise<T>):Promise<T>{
 const role=(await db.query("SELECT current_user AS role,current_setting('app.user_id',true) AS actor")).rows[0];
 if(role?.role!=='finance_api'||role.actor!==scope.ownerId||!scope.ownerId.startsWith('d46-scoped-compound-')||!uuid(scope.ownerId.slice('d46-scoped-compound-'.length))||
    !uuid(scope.chatId)||!uuid(scope.chatEpoch)||!uuid(scope.generation))throw new TypeError('SCOPED_C10_PREFLIGHT_SCOPE_DENIED');
 const grant=Object.freeze({profile:'disposable_local_preflight'} as const);
 grants.set(grant,{db,scope:Object.freeze({ownerId:scope.ownerId,chatId:scope.chatId,chatEpoch:scope.chatEpoch,generation:scope.generation})});
 try{return await use(grant);}finally{grants.delete(grant);}
}
const deny=(reason:'SCOPED_C10_PREFLIGHT_SCOPE_DENIED'|'SCOPED_C10_SOURCE_STALE'|'SCOPED_C10_DURABLE_DISPATCH_UNAVAILABLE'|'SCOPED_C10_ZERO_SLOTS_UNPROVED')=>
 ({status:'blocked' as const,reason});

async function noDurableSlots(db:PoolClient,owner:string,requestId:string){
 const row=(await db.query<{clean:boolean}>(`SELECT
  current_user='finance_api' AND current_setting('app.user_id',true)=$1
  AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2)
  AND NOT EXISTS(SELECT 1 FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2)
  AND NOT EXISTS(SELECT 1 FROM finance.analyzer_message WHERE user_id=$1 AND id=$2) AS clean`,[owner,requestId])).rows[0];
 return row?.clean===true&&await recognitionHasNoCommercialRows(db,owner,requestId);
}

/** Detached, read-only origin check. It requires the real C09-issued proof
 * and live C04 source; it cannot rehydrate from a marked object or produce a
 * signed C10 commit. Zero rows in this test differ from a deployed writer's
 * required lease, journal, access, reservation and commit verification. */
export async function observeScopedCompoundPublicationPreflight(grant:Grant,plan:ScopedCompoundPlanProof,result:ScopedCompoundResultProof,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const test=grants.get(grant);
 if(!test||Object.entries(test.scope).some(([field,value])=>basis[field]!==value))return deny('SCOPED_C10_PREFLIGHT_SCOPE_DENIED');
 const proposed=readRecognitionScopedCompoundResult(result,plan,source,basis);
 if(!proposed)return deny('SCOPED_C10_SOURCE_STALE');
 // A verified, scoped synthetic mock is still not the deployed transactional
 // journal. No native-only answer or placeholder may bypass this denial.
 if(proposed.glossary.route!=='local'||proposed.interpretationReceiptDigest!==null)return deny('SCOPED_C10_DURABLE_DISPATCH_UNAVAILABLE');
 const current=await recheckRecognitionScopedCompoundResult(result,plan,source,basis,budget);
 if(!current||current!==proposed)return deny('SCOPED_C10_SOURCE_STALE');
 const {requestId}=current.frame;
 if(!await noDurableSlots(test.db,test.scope.ownerId,requestId))return deny('SCOPED_C10_ZERO_SLOTS_UNPROVED');
 if(grants.get(grant)!==test||readRecognitionScopedCompoundResult(result,plan,source,basis)!==current)return deny('SCOPED_C10_SOURCE_STALE');
 const {native,glossary}=current;
 // Hash and fixed roles only; no financial figure, original quote/note,
 // public definition text, statement or operation identifiers are copied.
 const marker=freezeRecognitionValue({version:scopedCompoundLocalPreflightVersion,frame:{...current.frame},
  scopeDigest:recognitionDigest({version:scopedCompoundLocalPreflightVersion,...test.scope}),partitionDigest:current.partitionDigest,
  outerPlanDigest:current.outerPlanDigest,registryHash:current.registryHash,resultDigest:current.resultDigest,
  native:{role:'certified_ledger_total' as const,nodeId:native.nodeId,planDigest:native.planDigest,receiptDigest:native.receiptDigest,
   windowDigest:native.windowDigest,contributorDigest:native.contributorDigest,transactionsDigest:recognitionDigest([...native.transactions]),
   statementFilesDigest:recognitionDigest([...native.statementFiles])},
  glossary:{role:'public_catalog_definition' as const,nodeId:glossary.nodeId,planDigest:glossary.planDigest,
   sourceDigest:glossary.sourceDigest,receiptDigest:glossary.receiptDigest,definitionDigest:glossary.definitionDigest},
  accounting:{kind:'zero_preflight_rows' as const,dispatches:0 as const,reservations:0 as const}});
 // Separate typed preview, returned only within the still-live test. No
 // legacy widget, fabricated execution, embedded note or stored reply.
 const view=freezeRecognitionValue({version:'cashneuro-recognition-scoped-compound-preview/1' as const,sections:[
  {kind:'certified_ledger_total' as const,metric:native.metric,period:{...native.period},totalMinor:native.totalMinor,count:native.count},
  {kind:'public_catalog_definition' as const,concept:glossary.concept,definition:glossary.definition},
 ]});
 return Object.freeze({status:'preflight_only' as const,marker,view});
}

/** Compare a transported candidate only while the original test scope and
 * proofs are live. Never used for transcript or completed-ID replay. */
export async function matchesScopedCompoundLocalPreflight(candidate:unknown,
 ...input:Parameters<typeof observeScopedCompoundPublicationPreflight>){
 const fresh=await observeScopedCompoundPublicationPreflight(...input);
 return fresh.status==='preflight_only'&&isDeepStrictEqual(candidate,fresh.marker);
}
