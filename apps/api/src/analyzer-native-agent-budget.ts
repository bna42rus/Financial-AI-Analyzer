import type {PoolClient} from 'pg';
import type {CostPolicy} from './analyzer-cost.ts';
import {nativeHash} from '../../../packages/analyzer/src/agent/native-permit.ts';
import {rubAmount,CostError} from '../../../packages/analyzer/src/cost.ts';
export function nativeParentScope(p:CostPolicy){return nativeHash(JSON.stringify([p.projectId,p.projectPeriodStart,p.projectPeriodEnd,p.projectLimitRub,p.projectLimitEnforced!==false]));}
// The database parent key does NOT include a mutable limit. Keep the
// accounting cohort stable on limit changes; the full parentScope separately
// freezes the original authorization and must still match.
export const nativeBudgetCohort=(p:CostPolicy)=>nativeHash(JSON.stringify([p.projectId,p.projectPeriodStart]));
export const nativeProjectPrefix=(cohort:string)=>'staging/agent-acceptance/'+cohort.slice(0,16)+'/';
/** The prefix is only a conservative accounting index, not authority. The
 * entire binding is verified in the permit. No user/URL can choose the parent.
 * Caller holds the ordinary parent project lock from BEFORE each reservation. */
export async function assertNativeParentHeadroom(db:PoolClient,p:CostPolicy,extra=0n){
 if(p.projectLimitEnforced===false)return;
 const prefix=nativeProjectPrefix(nativeBudgetCohort(p)),row=(await db.query(`SELECT coalesce(sum(spent_atoms+reserved_atoms),0)::text held FROM commerce.ai_project_budget
 WHERE (project_id=$1 AND period_start=$2) OR left(project_id,length($3::text))=$3`,[p.projectId,p.projectPeriodStart,prefix])).rows[0];
 if(!row||BigInt(row.held)+extra>rubAmount(p.projectLimitRub))throw new CostError('AI_PROJECT_COST_EXHAUSTED');
}
