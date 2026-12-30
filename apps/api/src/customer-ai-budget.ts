import {HttpError} from './types.ts';
import type {PoolClient} from 'pg';
import {baseMonthlyCost,CostError} from '../../../packages/analyzer/src/cost.ts';
export const unitsPerMonth=10_000;
// Historical development snapshots called request count a quota. Keep any other
// purchased allowance intact, even when an operator selected the same number.
export function paidAnalyzerUnits(tariffId:string,kind:string,quota:number){
 return tariffId==='development-month'&&kind==='calendar_months'&&quota===150?unitsPerMonth:quota;
}
const atomsPerUnit=baseMonthlyCost/BigInt(unitsPerMonth);

async function accessUsage(db:PoolClient,userId:string){
 const row=(await db.query(`SELECT *,commerce.finance_purchased_used() AS purchased_used FROM commerce.finance_customer_allowance()
  WHERE current_setting('app.user_id',true)=$1`,[userId])).rows[0] as {period_end:Date;quota:number;base_remaining:string;purchased_remaining:string;purchased_used:string;manual:boolean}|undefined;
 if(!row)throw new CostError('AI_BUDGET_PERIOD_REQUIRED');
 return row;
}
export async function customerAiBudget(db:PoolClient,userId:string){
 const row=await accessUsage(db,userId);
 const toUnits=(atoms:string)=>Math.min(Number(BigInt(atoms)/atomsPerUnit),Number.MAX_SAFE_INTEGER);
 const exhausted=BigInt(row.base_remaining)+BigInt(row.purchased_remaining)<=0n;
 const awaiting=exhausted&&!!(await db.query("SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1 AND step<>'classification' AND state IN ('reserved','unknown') LIMIT 1",[userId])).rowCount;
 return {exhausted,awaitingSettlement:awaiting,totalLimit:row.quota+toUnits(row.purchased_remaining)+toUnits(row.purchased_used),limit:row.quota,remaining:toUnits(row.base_remaining),extra:toUnits(row.purchased_remaining),resetAt:row.period_end,manual:row.manual};
}
// Admission is a distinct, free check. A zero-balance account can still open
// history, top up, or reconcile existing request IDs. Never use rounded units.
export async function requireNewAnalyzerAllowance(db:PoolClient,userId:string){
 const row=(await db.query<{positive:boolean}>(`SELECT base_remaining+purchased_remaining>0 AS positive FROM commerce.finance_customer_allowance() WHERE current_setting('app.user_id',true)=$1`,[userId])).rows[0];
 if(!row)throw new HttpError(409,'AI_BUDGET_PERIOD_REQUIRED');
 if(!row.positive)throw new HttpError(409,'AI_CUSTOMER_ALLOWANCE_EMPTY');
}
export async function assertCustomerAiBudget(db:PoolClient,userId:string,quote:bigint){
 // The quote needs only the two available balances. The full display
 // projection recomputes the same ledger for purchased units already used.
 // Keep JIT out of this short reservation transaction only.
 await db.query('SET LOCAL jit = off');
 const {rows:[row]}=await db.query<{base_remaining:string;purchased_remaining:string}>(
  "SELECT base_remaining,purchased_remaining FROM commerce.finance_customer_allowance() WHERE current_setting('app.user_id',true)=$1",
  [userId],
 );
 if(!row)throw new CostError('AI_BUDGET_PERIOD_REQUIRED');
 if(quote>BigInt(row.base_remaining)+BigInt(row.purchased_remaining))throw new CostError('AI_USER_COST_EXHAUSTED');
}
