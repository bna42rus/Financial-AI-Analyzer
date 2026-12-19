import { isDeepStrictEqual as same } from 'node:util';
import type { PoolClient } from 'pg';
import type { OperationRow } from '../../../packages/finance-core/src/operations.ts';
import { pgRevision } from './analyzer-recognition-read-contract.ts';
import type { NextRecognitionStoreContext } from './analyzer-next-store.ts';
import { recognitionExecutionKey, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import { executeRecognitionPlan } from './analyzer-recognition-execute.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { compileRecognitionPlan, recognitionStepDescriptor } from './analyzer-recognition-plan.ts';
import type { SealedRecognitionPlan, VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { projectObservedRecurringHistory, isCurrentHistoricalRecurringRecipe, proveHistoricalRecurringSource }
  from './analyzer-recognition-recurring-history-source.ts';
import type { HistoricalRecurringRecipe } from './analyzer-recognition-recurring-history-source.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';
import { operationsDataset } from './operations.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';

export const historicalRecurringNodeId='historical-recurring';
const id=historicalRecurringNodeId;
const signature={action:'compute',subject:'report',operation:'sum'} as const;
const key=recognitionExecutionKey(signature);
export const historicalRecurringLocator='ledger.recurring_history_observed/1';
const digest=/^[a-f0-9]{64}$/u;
type Ports=Pick<NextRecognitionStoreContext,'basis'|'within'|'readRecognitionExtraction'>&
  Pick<RecognitionPlanPorts,'current'|'claimExecution'>;
export type HistoricalRecurringGrant=Readonly<{source:RecognitionExtractionSource;recipe:HistoricalRecurringRecipe;node:VerifiedRecognitionNode}>;
type StepReceipt=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Contribution=Readonly<{row:OperationRow;minor:bigint}>;
type Lineage=Readonly<{id:string;revision:string;observation:string;file:string|null;edgeDigest:string}>;
type Origin=Readonly<{id:string;revision:string;observation:string;currency:string;nativeCurrency:string|null;sourceMinor:string;nativeMinor:string|null;
  forward:string|null;row:string|null;reverse:string|null;rowStatus:string|null;file:string|null;blocked:boolean|null;
  fileCancelled:boolean|null;batch:string|null;batchCancelled:boolean|null;batchStatus:string|null;batchGeneration:string|null}>;
const deny=async()=>false;

export function bindHistoricalRecurringGrant(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):HistoricalRecurringGrant|null{
  // No legacy global/erasure shortcut for this opt-in read. The store lane
  // must already have pinned the complete authorization and current chat frame.
  if(basis.globalScope!=='unfiltered'||typeof basis.globalSnapshotDigest!=='string'||
     !digest.test(basis.globalSnapshotDigest)||!pgRevision(basis.accessRevision)||!pgRevision(basis.erasureRevision)||
     typeof basis.chatId!=='string'||!basis.chatId||typeof basis.chatEpoch!=='string'||!basis.chatEpoch||
     basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
  const bound=proveHistoricalRecurringSource(source,basis,budget);
  if(bound.status!=='proved_history_source')return null;
  const {recipe}=bound;
  const parameters={'analysis.metric':'gross_expenses','analysis.grouping':'merchant','analysis.purpose':'recurring'};
  const conditions={rows:{field:'period',op:'eq',value:recipe.period}};
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...signature,parameters,conditions}]}));
  const owner='ledger', voice=semantic.tasks[0]!;
  const [intent,surface,period]=recipe.sourceSpans;
  if(!intent||!surface||!period||!same(voice,{...signature,parameters,conditions}))return null;
  const patterns=[
    {kind:'intent',path:['action'],value:signature.action,role:'historical_read',span:intent},
    {kind:'subject',path:['subject'],value:signature.subject,role:'historical_merchant_report',span:surface},
    {kind:'operation',path:['operation'],value:signature.operation,role:'registry_operation',span:surface},
    {kind:'parameter',path:['parameters','analysis.metric'],value:parameters['analysis.metric'],role:'recorded_gross_debits',span:surface},
    {kind:'parameter',path:['parameters','analysis.grouping'],value:parameters['analysis.grouping'],role:'descriptive_merchant_bucket',span:surface},
    {kind:'parameter',path:['parameters','analysis.purpose'],value:parameters['analysis.purpose'],role:'history_not_forecast',span:surface},
    {kind:'condition',path:['conditions','rows'],value:conditions.rows,role:'completed_civil_interval',span:period},
  ] as const;
  const obligations:Parameters<typeof compareRecognitionCoverage>[0]['obligations']=patterns.map((p,i)=>({
    id:id+':'+i,start:p.span.start,end:p.span.end,
    atom:{branch:id,owner,kind:p.kind,path:p.path,normalized:p.value,role:p.role,unit:null,polarity:'positive',scope:'history'},
  }));
  const proof=compareRecognitionCoverage({original:source.evidence.text,obligations,claims:obligations.map(o=>({
    occurrence:o.id,atom:o.atom,sourceObligations:[o.id],
  })),issues:[],origins:[],hard:{schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',
    dependencies:'pass',presentation:'pass',effects:'pass'},grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget);
  if(proof.proof!=='true')return null;
  return Object.freeze({source,recipe,node:freezeRecognitionValue<VerifiedRecognitionNode>({...signature,id,visible:true,proof:'true',parameters,conditions,
    requestedOutputs:[recognitionResultKey]})});
}

const maxContributors=512;
// Require the active directed physical observation, not an arbitrary matching
// amount, and consider both import pointers. Missing joined statuses cannot be
// reinterpreted as a manual origin. First pass deliberately refuses merged or
// multi-observation paths until a full canonical ancestry proof is available.
const originsSql=`SELECT t.id,t.revision::text,o.id AS observation,o.amount_minor AS "sourceMinor",o.currency,
 o.operation_currency AS "nativeCurrency",o.operation_amount_minor AS "nativeMinor",o.import_row_id AS forward,r.id AS "row",r.observation_id AS "reverse",r.status AS "rowStatus",
 f.id AS file,f.blocked,CASE WHEN f.id IS NOT NULL THEN f.cancelled_at IS NOT NULL END AS "fileCancelled",
 b.id AS batch,CASE WHEN b.id IS NOT NULL THEN b.cancelled_at IS NOT NULL END AS "batchCancelled",
 b.status AS "batchStatus",b.generation AS "batchGeneration",
 o.operation_date AS "sourceDate",o.posted_date AS "postedDate",o.source_kind AS "kind",o.merchant_text AS "sourceMerchant",
 f.file_hmac AS "fileEvidence",b.request_digest AS "batchEvidence",r.ordinal AS "rowOrdinal",
 t.corrections - 'description' AS corrections,t.semantics,t.decomposition,t.analytics_override AS override
 FROM finance.transaction t JOIN finance.source_observation o
   ON (o.user_id,o.id,o.transaction_id)=(t.user_id,t.source_observation_id,t.id)
 LEFT JOIN finance.ingestion_row r ON r.user_id=t.user_id AND (r.id=o.import_row_id OR r.observation_id=o.id)
 LEFT JOIN finance.ingestion_file f ON (f.user_id,f.id)=(t.user_id,r.file_id)
 LEFT JOIN finance.ingestion_batch b ON (b.user_id,b.id)=(t.user_id,f.batch_id)
 WHERE current_setting('app.user_id',true)=$1 AND t.user_id=$1 AND t.id=ANY($2::uuid[]) AND t.merged_into_id IS NULL
 AND NOT EXISTS(SELECT 1 FROM finance.transaction predecessor WHERE predecessor.user_id=t.user_id AND predecessor.merged_into_id=t.id)
 AND NOT EXISTS(SELECT 1 FROM finance.source_observation other WHERE other.user_id=t.user_id AND other.transaction_id=t.id AND other.id<>o.id)
 ORDER BY t.id,r.id LIMIT ${maxContributors+1}`;

async function attestOrigins(db:PoolClient,recipe:HistoricalRecurringRecipe,got:readonly Contribution[],budget:RecognitionWorkBudget){
  if(!got.length||got.length>maxContributors)return {reason:'history_terminal_limit'} as const;
  const values=new Map<string,Contribution>();
  for(const entry of got){
    budget.tick();
    const row=entry.row, part=row.parts[0];
    // Exactly one direct terminal expense per physical debit. An active refund
    // of that debit is a positive separate row, never part of gross history.
    if(values.has(row.id)||row.financialContract||row.decompositionActive||row.parts.length!==1||!part?.included||
       part.componentId!==null||part.allocationId!==null||part.basis.length!==0||part.role!=='expense'||
       part.amountMinor!==row.amountMinor||BigInt(part.amountMinor)!==-entry.minor)return {reason:'history_terminal_ancestry_unproved'} as const;
    values.set(row.id,entry);
  }
  return readOrigins(db,recipe,[...values.keys()],budget,values);
}

async function readOrigins(db:PoolClient,recipe:HistoricalRecurringRecipe,ids:readonly string[],budget:RecognitionWorkBudget,
 values?:ReadonlyMap<string,Contribution>){
  if(!ids.length||ids.length>maxContributors)return {reason:'history_terminal_limit'} as const;
  const {ownerId,generation}=recipe.scope;
  const set=new Set(ids);
  if(set.size!==ids.length)return {reason:'history_origin_unproved'} as const;
  const origins=(await db.query<Origin>(originsSql,[ownerId,ids])).rows;
  if(origins.length!==set.size)return {reason:'history_origin_unproved'} as const;
  const lineage:Lineage[]=[],seen=new Set<string>(),observations=new Set<string>();
  for(const item of origins){
    budget.tick();
    const contribution=values?.get(item.id);
    if(!set.has(item.id)||values&&!contribution||seen.has(item.id)||observations.has(item.observation)||!item.observation||!pgRevision(item.revision))
      return {reason:'history_origin_unproved'} as const;
    if(item.currency!=='RUB'||item.nativeCurrency===null&&item.nativeMinor!==null||
       item.nativeCurrency!==null&&(item.nativeCurrency!=='RUB'||item.nativeMinor!==item.sourceMinor))
      return {reason:'history_denomination_unproved'} as const;
    if(contribution&&item.sourceMinor!==contribution.row.amountMinor)return {reason:'history_terminal_ancestry_unproved'} as const;
    const manual=[item.forward,item.row,item.reverse,item.rowStatus,item.file,item.blocked,item.fileCancelled,
      item.batch,item.batchCancelled,item.batchStatus,item.batchGeneration].every(v=>v===null)&&!contribution?.row.imports?.length;
    const imported=!!item.forward&&item.forward===item.row&&item.reverse===item.observation&&item.rowStatus==='imported'&&
      !!item.file&&item.blocked===false&&item.fileCancelled===false&&!!item.batch&&item.batchCancelled===false&&
      ['completed','partial'].includes(item.batchStatus??'')&&item.batchGeneration===generation&&
      (!contribution||contribution.row.imports?.length===1&&contribution.row.imports[0]!.fileId===item.file&&contribution.row.imports[0]!.batchId===item.batch);
    if(!manual&&!imported)return {reason:'history_origin_unproved'} as const;
    lineage.push({id:item.id,revision:item.revision,observation:item.observation,file:item.file,edgeDigest:recognitionDigest({...item})});
    seen.add(item.id);observations.add(item.observation);
  }
  return {lineage};
}

type Observed=Readonly<{value:JsonObject;transactions:readonly string[];statements:readonly string[];lineageDigest:string}>;
const observations=new WeakMap<Observed,HistoricalRecurringGrant>();
export const historicalRecurringGrantCurrent=(grant:HistoricalRecurringGrant,basis:JsonObject)=>
  isCurrentHistoricalRecurringRecipe(grant.recipe,grant.source)&&grant.source.frame.basisDigest===recognitionDigest(basis);
export const ownsHistoricalRecurringObservation=(observed:Observed,grant:HistoricalRecurringGrant)=>observations.get(observed)===grant;

export async function readHistoricalRecurringObservation(db:PoolClient,grant:HistoricalRecurringGrant,work:RecognitionWorkBudget):Promise<Observed|{reason:string}>{
  const {recipe,source}=grant;
  const live=()=>isCurrentHistoricalRecurringRecipe(recipe,source);
  if(!live())return {reason:'history_source_stale'};
  const actor=(await db.query<{actor:string|null}>("SELECT current_setting('app.user_id',true) AS actor")).rows[0]?.actor;
  if(actor!==recipe.scope.ownerId)return {reason:'history_snapshot_mismatch'};
  const dataset=await operationsDataset(db,recipe.scope.ownerId);
  if(dataset.state.generation!==recipe.scope.generation||dataset.state.revision!==recipe.scope.dataRevision)
    return {reason:'history_snapshot_mismatch'};
  const contributors:Contribution[]=[];
  const result=projectObservedRecurringHistory(recipe,{scope:recipe.scope,catalog:dataset.state,rows:dataset.operations,
    unresolvedRepeatIds:dataset.state.duplicateCandidates.flatMap(x=>[x.leftId,x.rightId])},work,
    (row,minor)=>contributors.push({row,minor}));
  if(result.status!=='observed_history_projection')return {reason:result.reason};
  const attested=await attestOrigins(db,recipe,contributors,work);
  if('reason'in attested)return {reason:attested.reason!};
  if(!live())return {reason:'history_source_stale'};
  const value:JsonObject={query:structuredClone(result.query) as unknown as JsonObject,
    analysis:structuredClone(result.analysis) as unknown as JsonObject,meaning:result.meaning,coverage:'observed_only'};
  const observed=freezeRecognitionValue({value,transactions:attested.lineage.map(l=>l.id).sort(),
    statements:[...new Set(attested.lineage.flatMap(l=>l.file?[l.file]:[]))].sort(),
    lineageDigest:recognitionDigest(attested.lineage)});
  observations.set(observed,grant);
  return observed;
}

export type HistoricalRecurringObservation=Observed;
export async function verifiesCurrentHistoricalRecurringOrigins(db:PoolClient,grant:HistoricalRecurringGrant,
  transactions:readonly string[],statements:readonly string[],lineageDigest:string,budget:RecognitionWorkBudget){
  if(!isCurrentHistoricalRecurringRecipe(grant.recipe,grant.source))return false;
  const check=await readOrigins(db,grant.recipe,transactions,budget);
  if('reason'in check)return false;
  return isCurrentHistoricalRecurringRecipe(grant.recipe,grant.source)&&
    same(check.lineage.map(l=>l.id).sort(),transactions)&&
    same([...new Set(check.lineage.flatMap(l=>l.file?[l.file]:[]))].sort(),statements)&&
    recognitionDigest(check.lineage)===lineageDigest;
}

export function historicalRecurringReceipt(observed:Observed,plan:SealedRecognitionPlan):StepReceipt {
  const grant=observations.get(observed);
  if(!grant||!isCurrentHistoricalRecurringRecipe(grant.recipe,grant.source)||plan.nodes.length!==1||!same(plan.nodes[0],grant.node)||
    plan.bindings.length||plan.requestId!==grant.source.frame.requestId||plan.sourceDigest!==grant.source.frame.sourceDigest||
    plan.basisDigest!==grant.source.frame.basisDigest)throw new TypeError('HISTORY_UNSEALED_INPUT');
  return {stepId:id,executionKey:key,basisDigest:plan.basisDigest,status:'partial',outputs:{[recognitionResultKey]:{
    quality:'partial',value:observed.value,type:'display_result',role:'display',referenceEligible:false,
    provenance:{locator:historicalRecurringLocator,source:'observed_ledger_only',unit:'RUB',basisDigest:plan.basisDigest,
      planDigest:plan.planDigest,sourceDigest:plan.sourceDigest,lineageDigest:observed.lineageDigest}}}};
}

/** Unwired C04 → sealed C09 entry. Only the existing trusted store may supply
 * within/current/claim and an active extraction handle. No caller-supplied
 * dataset or expected values; no dispatch, statement-completeness or C10. */
export async function executeHistoricalRecurringRead(scope:Ports,budget:RecognitionWorkBudget){
  const unavailable=(reason:string)=>({status:'unavailable' as const,reason});
  try{
    const issued=await scope.readRecognitionExtraction(budget);
    if(issued.status!=='issued')return unavailable('history_source_unproved');
    const leaf=bindHistoricalRecurringGrant(issued.source,scope.basis,budget);
    if(!leaf)return unavailable('history_source_unproved');
    const {source,recipe,node}=leaf;
    const {requestId,sourceDigest,basisDigest}=source.frame;
    const active=()=>isCurrentHistoricalRecurringRecipe(recipe,source)&&recognitionDigest(scope.basis)===basisDigest;
    const compiled=await compileRecognitionPlan({basis:scope.basis,requestId,sourceDigest,nodes:[node],bindings:[]},{
      current:async frame=>active()&&frame.requestId===requestId&&frame.basisDigest===basisDigest&&frame.sourceDigest===sourceDigest,
      verifyNode:async(n,d)=>active()&&same(n,node)&&d.key===key&&d.owner==='ledger'&&d.adapter==='ledger'&&!d.internal&&
        d.outputs.some(o=>o.key===recognitionResultKey&&o.type==='display_result'&&o.reference===false),
      verifyBinding:deny,
    },budget);
    const plan=compiled.envelope;
    if(!plan||plan.bindings.length||plan.blocked.length||plan.pruned.length||!same(plan.plan.outputs,[{ref:id,output:recognitionResultKey}])||
       plan.plan.steps.length!==1||recognitionStepDescriptor(plan,plan.plan.steps[0]!).key!==key)return unavailable('history_registry_shape_unproved');
    const expectedStep={id,action:signature.action,operation:key,inputs:{...node.parameters,rows:node.conditions!.rows!}};
    if(!same(plan.plan.steps[0],expectedStep))return unavailable('history_registry_shape_unproved');
    const current=async(p:SealedRecognitionPlan)=>p===plan&&active()&&await scope.current(p)&&active();
    let receipt:StepReceipt|undefined,publishedLineageDigest:string|undefined,blockedReason:string|undefined;
    const execution=await executeRecognitionPlan(plan,{
      current,claimExecution:async p=>await current(p)&&await scope.claimExecution(p)&&await current(p),
      verifyResultBinding:deny,verifyIndependentOutput:deny,
      materialize:async()=>{throw new TypeError('HISTORY_REFERENCE_DENIED');},
      validateMaterialized:async(step,descriptor,sources,p)=>p===plan&&active()&&!sources.length&&descriptor.key===key&&same(step,expectedStep),
      async invoke(step,descriptor,sources,p,work){
        if(p!==plan||!active()||!same(step,expectedStep)||sources.length||descriptor.key!==key||receipt)
          throw new TypeError('HISTORY_UNSEALED_INPUT');
        const base={stepId:id,executionKey:key,basisDigest};
        const block=(reason:string)=>{blockedReason=reason;return {...base,status:'unavailable' as const,
          outputs:{[recognitionResultKey]:{quality:'unavailable' as const,reason}}};};
        receipt=await scope.within(async db=>{
          if(!active())return block('history_source_stale');
          // The already issued original is scoped by the store's within()
          // guard. Re-entering readRecognitionExtraction here would nest
          // its guarded transaction and wait on the same workspace lease.
          const observed=await readHistoricalRecurringObservation(db,leaf,work);
          if(!active())return block('history_source_stale');
          if('reason'in observed)return block(observed.reason);
          publishedLineageDigest=observed.lineageDigest;
          return historicalRecurringReceipt(observed,plan);
        });
        return receipt;
      },
      verifyResult:async(result,step,d,p)=>p===plan&&active()&&d.key===key&&same(step,expectedStep)&&!!receipt&&same(result,receipt),
      verifyOutput:async(fact,o,result,d,p)=>p===plan&&active()&&d.key===key&&o.key===recognitionResultKey&&o.reference===false&&
        !!receipt&&same(result,receipt)&&same(fact,receipt.outputs[recognitionResultKey])&&!fact.referenceEligible&&fact.quality==='partial',
      classifyError:async()=> 'global',
    },budget);
    if(execution.status!=='partial'||!publishedLineageDigest)return unavailable(blockedReason??'history_execution_unproved');
    return freezeRecognitionValue({status:'staged_observed_history' as const,planDigest:plan.planDigest,execution});
  }catch(error){
    if(error instanceof RecognitionWorkLimit)return unavailable('work_limit');
    if(error instanceof TypeError||error instanceof RangeError)return unavailable('history_registry_or_scope_unproved');
    throw error;
  }
}
