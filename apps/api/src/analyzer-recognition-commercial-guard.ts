import type {PoolClient} from 'pg';
/** A deterministic publication may not conceal a model request, reservation
 * or billed unit. Pure locked-snapshot check, no permission or transport. */
export async function recognitionHasNoCommercialRows(db:PoolClient,ownerId:string,id:string):Promise<boolean>{
  const {rows}=await db.query<{clean:boolean}>(`SELECT NOT EXISTS(SELECT 1 FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2)
   AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2)
   AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2) AS clean`,[ownerId,id]);
  return rows[0]?.clean===true;
}
