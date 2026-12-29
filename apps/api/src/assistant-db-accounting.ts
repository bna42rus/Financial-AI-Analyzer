import {agentSlot} from '../../../packages/analyzer/src/agent/limits.ts';
import {dispatchLimits,userDispatchCapacityCode} from './analyzer-dispatch-admission.ts';
/** Shared SQL accounting for both assistant workflows. Caller holds its short
 * authorized transaction. Settlement deliberately survives access revocation. */
import type {PoolClient} from 'pg';
import type {DispatchBound,Usage} from '../../../packages/analyzer/src/cost.ts';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import {reserveCost,settleCost} from './analyzer-cost.ts';
import {confirmNativeSharedMonthlyReservation,nativeSharedMonthlyAiCostVersion} from './analyzer-native-shared-monthly-cost.ts';
import type {CostPolicy} from './analyzer-cost.ts';
import type {reserveWithSyntheticSharedMonthlyCost} from './analyzer-synthetic-shared-monthly-cost.ts';
import {HttpError} from './types.ts';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';

export function assistantCallStep(index:number):'assistant_0'|'assistant_1'|'assistant_2'{
 if(!Number.isInteger(index)||index<0||index>2)throw new AssistantError('ASSISTANT_CALL_LIMIT');
 return `assistant_${index}` as ReturnType<typeof assistantCallStep>;
}
export async function assertUserDispatchCapacity(db:PoolClient,userId:string,parallel:boolean,id?:string,step?:string,scopedProvider?:AssistantProvider){
 await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cloud-task-dispatch:'+userId]);
 if(id&&step&&(await db.query('SELECT 1 FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2 AND step=$3',[userId,id,step])).rowCount)throw new HttpError(409,'AI_DELIVERY_UNKNOWN');
 const retained=parallel&&scopedProvider&&id&&step&&/^agent_[0-7]$/u.test(step)?
  await (await import('./analyzer-native-agent-grant.ts')).targetedRetainedForDispatch(db,scopedProvider,userId,id):null;
 const outstanding=(await db.query(`SELECT count(*)::int AS n,
  bool_or(c.state IS DISTINCT FROM 'reserved' OR $2 AND (c.dispatch_until IS NULL OR c.dispatch_until<=clock_timestamp())) AS needs_reconciliation
  FROM commerce.analyzer_request r
  LEFT JOIN commerce.ai_cost_reservation c USING(user_id,request_id,step)
  WHERE r.user_id=$1 AND (r.state='sent' OR r.usage_state='unknown')
  AND NOT ($3::uuid IS NOT NULL AND r.request_id=$3 AND r.step='agent_0' AND c.state IS NOT DISTINCT FROM 'unknown')
  AND NOT (r.state='failed' AND c.state IS NOT DISTINCT FROM 'released' AND c.settled_atoms IS NOT DISTINCT FROM 0
   AND c.reported_input_tokens IS NULL AND c.reported_output_tokens IS NULL)`,[userId,parallel,retained])).rows[0];
 if(outstanding?.n){
  if(outstanding.needs_reconciliation)throw new HttpError(409,'AI_COST_RECONCILIATION_REQUIRED');
  if(!parallel)throw new HttpError(409,'AI_COST_RESERVED');
  if(outstanding.n>=dispatchLimits.activeUser)throw new HttpError(409,userDispatchCapacityCode);
 }
}

export async function reserveAssistantCall(db:PoolClient,userId:string,id:string,index:number,fingerprint:string,bound:DispatchBound,cycle:{anchorExact:string;periodExact:string},provider:AssistantProvider,tag:'cashneuro-assistant/1'|'cashneuro-analyzer-next/1'|'cashneuro-agent/1'='cashneuro-assistant/1',policy:CostPolicy=provider.policy,parallel=false,
 sharedMonthlyCost?:Parameters<typeof reserveWithSyntheticSharedMonthlyCost>[1]){
 const step=tag==='cashneuro-agent/1'?agentSlot(index):assistantCallStep(index);
 const cap=provider.environment==='test'||sharedMonthlyCost!==undefined?
  await import('./analyzer-synthetic-shared-monthly-cost.ts'):undefined;
 if(sharedMonthlyCost!==undefined?
   (tag!=='cashneuro-analyzer-next/1'||index!==0||!parallel||!cap?.matchesSyntheticSharedMonthlyCostGrant(sharedMonthlyCost,provider,provider.pool,userId)):
   cap?.requiresSyntheticSharedMonthlyCost(provider,userId))throw new HttpError(409,'AI_CHAT_PROTOCOL_CHANGED');
 await assertUserDispatchCapacity(db,userId,parallel,id,step,tag==='cashneuro-agent/1'?provider:undefined);
 await db.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,period_start,anchor_at,usage_state)
  VALUES($1,$2,$3,$4,'sent',$5,$6,$7,$8,'not_sent')`,[userId,id,step,fingerprint,tag,bound.modelVersion,cycle.periodExact,cycle.anchorExact]);
 await provider.prepareDispatch?.(db,policy,parallel);
 const anchorAt=provider.costPeriod==='project'?(provider.diagnosticCustomerAnchor??policy.projectPeriodStart):cycle.anchorExact;
 const periodStart=provider.costPeriod==='project'?(provider.diagnosticCustomerAnchor??policy.projectPeriodStart):cycle.periodExact;
 const identity={userId,requestId:id,step,anchorAt,periodStart};
 if(sharedMonthlyCost!==undefined)await cap!.reserveWithSyntheticSharedMonthlyCost(db,sharedMonthlyCost,provider,identity,policy,bound,parallel);
 else await reserveCost(db,identity,policy,bound,parallel);
 await provider.authorizeDispatch(db,policy,parallel);
 if(policy.sharedCustomerMonthlyCost===nativeSharedMonthlyAiCostVersion)await confirmNativeSharedMonthlyReservation(db,identity,true);
}
export async function settleAssistantCall(db:PoolClient,userId:string,id:string,index:number,usage?:Usage,disposition?:'not_sent',agent=false){
 const step=agent?agentSlot(index):assistantCallStep(index),changed=await settleCost(db,userId,id,step,usage,disposition==='not_sent');
 const reservation=(await db.query('SELECT state FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2 AND step=$3',[userId,id,step])).rows[0];
 if(!reservation)throw new HttpError(409,'AI_COST_RECONCILIATION_REQUIRED');
 if(disposition==='not_sent'){
  // A committed reservation pessimistically marks usage unknown; the local
  // not-sent proof is the only permission to reverse that mark.
  const transitioned=await db.query(`UPDATE commerce.analyzer_request SET state='failed',usage_state='not_sent',error_code='ASSISTANT_TURN_DEADLINE',updated_at=clock_timestamp()
   WHERE user_id=$1 AND request_id=$2 AND step=$3 AND
   ((state='sent' AND usage_state='unknown') OR (state='failed' AND usage_state='not_sent' AND error_code='ASSISTANT_TURN_DEADLINE'))`,[userId,id,step]);
  if(reservation.state!=='released'||transitioned.rowCount!==1)throw new HttpError(409,'AI_COST_RECONCILIATION_REQUIRED');
  return changed;
 }
 // A late timeout cannot downgrade already reported usage or release a hold.
 if(!usage&&reservation.state!=='unknown')return changed;
 await db.query(`UPDATE commerce.analyzer_request SET state=CASE WHEN $4='received' AND NOT EXISTS(SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2 AND state='pending') THEN 'completed' ELSE $4 END,usage_state=$5,input_tokens=$6,output_tokens=$7,model_version=$8,updated_at=clock_timestamp()
  WHERE user_id=$1 AND request_id=$2 AND step=$3 AND state IN ('sent','received','unknown') AND ($5='reported' OR usage_state<>'reported')`,[userId,id,step,usage?'received':'unknown',usage?'reported':'unknown',usage?.inputTokens??null,usage?.outputTokens??null,usage?.modelVersion??null]);
 return changed;
}
