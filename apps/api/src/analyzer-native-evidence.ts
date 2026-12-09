import type {PoolClient} from 'pg';
import type {NativePurchaseFact} from './analyzer-next-extended-ledger.ts';
/** All surviving source observations of a canonical operation must agree
 * on the original denomination and associated booked amount. A later
 * statement with no original denomination does not erase older evidence;
 * conflicting values are explicitly unknown, never selected by recency. */
export async function readNativePurchaseEvidence(db:PoolClient,userId:string):Promise<Map<string,NativePurchaseFact>>{
 const rows=(await db.query<{id:string;minor:string;currency:string;booked:string;variants:number}>(`WITH evidence AS (
 SELECT finance.canonical_operation(s.user_id,s.transaction_id) AS id,s.operation_amount_minor::text AS minor,s.operation_currency AS currency,s.amount_minor::text AS booked
 FROM finance.source_observation s
 WHERE s.user_id=$1 AND s.operation_currency IS NOT NULL AND s.operation_amount_minor IS NOT NULL
 AND (s.import_row_id IS NULL OR EXISTS (SELECT 1 FROM finance.ingestion_row r JOIN finance.ingestion_file f ON f.user_id=r.user_id AND f.id=r.file_id WHERE r.user_id=s.user_id AND r.id=s.import_row_id AND r.status='imported' AND f.cancelled_at IS NULL))
 ) SELECT id,min(minor) AS minor,min(currency) AS currency,min(booked) AS booked,count(DISTINCT (minor,currency,booked))::int AS variants FROM evidence WHERE id IS NOT NULL GROUP BY id`,[userId])).rows;
 return new Map(rows.map(row=>[row.id,row.variants===1?{minor:row.minor,currency:row.currency,booked:row.booked}:{minor:'',currency:'',booked:'',conflict:true}]));
}
