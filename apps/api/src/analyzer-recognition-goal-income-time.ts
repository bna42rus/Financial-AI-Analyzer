import type {PoolClient} from 'pg';
import {goalNetIncomeConfirmationWindowMs} from './analyzer-recognition-read-contract.ts';

/** Use only the independently opened signed original's database timestamp.
 * This is a gate for admission/resume/commit, never a clock for replay. */
export async function goalNetIncomeConfirmationOpen(db:Pick<PoolClient,'query'>,openedAt:unknown){
 if(typeof openedAt!=='string'||openedAt.length!==24||!Number.isFinite(Date.parse(openedAt))||
  new Date(openedAt).toISOString()!==openedAt)return false;
 const current=(await db.query<{ok:boolean}>(`WITH observed AS MATERIALIZED(SELECT clock_timestamp() AS t)
  SELECT t>=$1::timestamptz AND t<$1::timestamptz+($2::integer*interval '1 millisecond') AS ok FROM observed`,
  [openedAt,goalNetIncomeConfirmationWindowMs])).rows[0];
 return current?.ok===true;
}
